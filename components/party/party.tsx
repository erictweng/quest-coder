"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { levelFromXp } from "../../lib/levels";
import { MAX_HELPERS } from "../../lib/party-assist";
import {
  everyoneReady, HEARTBEAT_MS, IDLE_POLL_MS_WITHOUT_REALTIME, inboxTopic, PARTY_SIZE, partyTopic, POLL_MS_WITHOUT_REALTIME,
  type Party, type PartyAction, type PartyMember, type PartyState
} from "../../lib/party";
import { PixelSprite } from "../medieval/sprites";
import { Compass } from "./compass";

/** A region's questline as the party card shows it (from the page's quest packs). */
export type PartyQuestInfo = { id: string; label: string; title: string; isBoss: boolean; brief?: string; xp?: number; gold?: number };

/** "✎ Solving Q2 · Bo helping" / "✚ Helping Ada" / "✓ Cleared 1" for a member during a party questline. */
function claimChip(p: Party, member: PartyMember, labelOf: (quest: string) => string) {
  const mine = (p.run?.claims ?? []).filter((c) => c.memberId === member.id);
  const solving = mine.find((c) => !c.cleared);
  const done = mine.filter((c) => c.cleared).length;
  const room = solving ? (p.assists ?? []).find((a) => a.quest === solving.quest && a.owner === member.id) : undefined;
  const helping = (p.assists ?? []).find((a) => a.helpers.some((h) => h.id === member.id));
  const names = room?.helpers.map((h) => (h.you ? "you" : h.name)).join(" & ");
  return (
    <>
      {solving ? <span className="mq-party-chip mq-party-chip--wait">✎ Solving {labelOf(solving.quest)}{names ? ` · ${names} helping` : ""}</span> : null}
      {helping ? <span className="mq-party-chip mq-party-chip--wait">✚ Helping {helping.ownerName} {labelOf(helping.quest)}</span> : null}
      {done ? <span className="mq-party-chip mq-party-chip--ok">✓ Cleared {done}</span> : null}
    </>
  );
}
type Message = { text: string; tone: "ok" | "warn" } | null;
export type PartyApi = {
  state: PartyState | null;
  busy: boolean;
  message: Message;
  act: (action: PartyAction) => Promise<string>;
  clearMessage: () => void;
  /** Show a notice on the party card (e.g. a refused quest open: lib/party-lock.ts). */
  notify: (text: string, tone?: "ok" | "warn") => void;
  /** The newest state, including one set a moment ago by `act`/`refresh` that hasn't rendered yet. */
  peek: () => PartyState | null;
  /** Fetch the party again now (e.g. after a party clear). */
  refresh: () => Promise<void>;
};

/**
 * Party state from /api/party. Every fetch is a heartbeat. With Supabase, empty Realtime pings on
 * `inbox:<key>` and `party:<id>` trigger a refetch and the heartbeat slows to 30 s; without it, poll every 3 s.
 */
export function useParty(signedIn: boolean): PartyApi {
  const [state, setStateRaw] = useState<PartyState | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const [live, setLive] = useState(false);
  const inFlight = useRef(false);
  // The newest state, readable before React renders it (a quest opened right after `act`/`refresh`).
  const latest = useRef<PartyState | null>(null);
  const setState = useCallback((next: PartyState | null) => { latest.current = next; setStateRaw(next); }, []);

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

  return { state, busy, message, act, clearMessage: () => setMessage(null), notify: (text, tone = "warn") => setMessage({ text, tone }), peek: () => latest.current, refresh: load };
}

function Knight() {
  return <PixelSprite name="knight" scale={3} />;
}

/** One party member as a row of the crew menu (components/frame/crew-box.tsx). The leader can remove others. */
function MemberRow({ member, canKick, busy, act, extra }: { member: PartyMember; canKick: boolean; busy: boolean; act: PartyApi["act"]; extra?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const level = levelFromXp(member.xp);
  const chip = member.leader ? <span className="mq-party-chip mq-party-chip--lead">♛ Leader</span>
    : extra ? null
    : member.ready ? <span className="mq-party-chip mq-party-chip--ok">✓ Ready</span>
    : <span className="mq-party-chip mq-party-chip--wait">… Not ready</span>;
  return (
    <li className="mq-crew-row" data-testid="party-member" data-name={member.name}>
      <button type="button" className="mq-crew-row__toggle" aria-expanded={canKick ? open : undefined} onClick={() => canKick && setOpen((v) => !v)} disabled={!canKick} aria-label={`${member.name}, level ${level.level}, ${member.leader ? "party leader" : member.ready ? "ready" : "not ready"}${member.online ? "" : ", offline"}`}>
        <span className="mq-avatar mq-crew-row__av" data-offline={member.online ? undefined : true}><Knight /></span>
        <span className="mq-crew-row__name">{member.name} <small>Lv {level.level}</small></span>
        {canKick ? <span className="mq-crew-row__chev" aria-hidden="true">▼</span> : null}
      </button>
      <span className="mq-party-state">{chip}{extra}{member.online ? null : <span className="mq-party-chip mq-party-chip--off">Offline</span>}</span>
      {canKick && open ? (
        <span className="mq-party-menu">
          <button type="button" className="mq-btn mq-btn--secondary mq-notch" disabled={busy} onClick={() => void act({ action: "kick", member: member.id })}>Remove {member.name} from party</button>
        </span>
      ) : null}
    </li>
  );
}

/** The crew menu's party section header: PARTY n of 3, who leads, the region, Leave party. */
export function PartyHead({ party, regionTitle }: { party: PartyApi; regionTitle?: (slug: string | null) => string | null }) {
  const { state, busy, act } = party;
  const p = state?.party;
  if (!p) return null;
  const me = p.members.find((m) => m.you);
  const leader = p.members.find((m) => m.leader);
  const region = regionTitle?.(p.run?.region ?? p.region) ?? null;
  return (
    <div className="mq-party-head" data-testid="party-head">
      <b>PARTY</b>
      <span>{p.members.length} of {PARTY_SIZE}</span>
      {me?.leader ? <span className="mq-party-chip mq-party-chip--lead">♛ You lead</span> : leader ? <span className="mq-party-chip mq-party-chip--lead">♛ {leader.name} leads</span> : null}
      {region ? <span className="mq-party-head__region">{region}</span> : null}
      <button type="button" className="mq-party-link" disabled={busy} onClick={() => void act({ action: "leave" })}>Leave party</button>
    </div>
  );
}

/**
 * The crew menu's party list: your own state chips, the others as rows, invites on the way, and empty seats.
 */
export function PartyRows({ party, onInvite, labelOf = (q) => q, assist }: {
  party: PartyApi; onInvite: () => void; labelOf?: (quest: string) => string;
  /** Party questline: the ✚ chip for a member you can help (components/party/assist-tray.tsx). */
  assist?: (memberId: string) => ReactNode;
}) {
  const { state, busy, act, message } = party;
  const p = state?.party;
  if (!p) return null;
  const me = p.members.find((m) => m.you);
  const others = p.members.filter((m) => !m.you);
  const seats = PARTY_SIZE - p.members.length - p.invites.length;
  const mine = p.run && me ? claimChip(p, me, labelOf) : !me?.leader ? (me?.ready ? <span className="mq-party-chip mq-party-chip--ok">✓ Ready</span> : <span className="mq-party-chip mq-party-chip--wait">… Not ready</span>) : null;
  return (
    <div className="mq-party" data-testid="party">
      {mine ? <div className="mq-party-me">You: {mine}</div> : null}
      <ul className="mq-party-list" aria-label={`Party, ${p.members.length} of ${PARTY_SIZE}`}>
        {others.map((member) => <MemberRow key={member.id} member={member} canKick={Boolean(me?.leader)} busy={busy} act={act} extra={p.run ? <>{claimChip(p, member, labelOf)}{assist?.(member.id)}</> : undefined} />)}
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
      {message && !p.run ? <p className={`mq-party-notice${message.tone === "warn" ? " is-warn" : ""}`} role="status">{message.text}</p> : null}
    </div>
  );
}

/** What the crew box's heads show: one dot per member (crew-box.tsx). */
export type CrewSeat = { id: string; name: string; you: boolean; leader: boolean; ready: boolean; online: boolean };
export function crewSeats(state: PartyState | null): CrewSeat[] | null {
  const p = state?.party;
  if (!p) return null;
  return p.members.map((m) => ({ id: m.id, name: m.name, you: m.you, leader: m.leader, ready: m.ready, online: m.online }));
}

/**
 * The party compass at the top-right of the map (components/party/compass.tsx). Members press it for READY;
 * the leader sees who they're waiting for, then START. START comes with the party questline (C3).
 */
export type BossAction = "start" | "join" | "open";

export function PartyMark({ party, regionTitle, questsOf, onOpenQuest, onBoss, onAssist }: {
  party: PartyApi;
  regionTitle: (slug: string | null) => string | null;
  /** C3: the region's quests (and boss) for the questline card. */
  questsOf?: (slug: string) => PartyQuestInfo[];
  onOpenQuest?: (id: string) => void;
  /** C4: Fight together (leader) / Join the fight / Open the fight. */
  onBoss?: (action: BossAction, bossId: string) => void;
  /** Assist: join a teammate's quest in the shared editor. Resolves to a problem to show, or null. */
  onAssist?: (quest: string) => Promise<string | null>;
}) {
  const { state, busy, act, message } = party;
  const [mode, setMode] = useState<"pick" | "shuffle">("pick");
  const p = state?.party;
  if (!p) return null;
  const draft = p.draft;
  if (draft && (draft.stage === "pick" || draft.stage === "resolving")) return null;
  const cancelled = draft?.stage === "cancelled" && draft.note ? <p className="mq-party-mark__note is-warn" role="alert">{draft.note}</p> : null;
  // A refused START/READY used to show only inside the friends book; say it here too.
  const problem = message?.tone === "warn" ? <p className="mq-party-mark__note is-warn" role="alert">{message.text}</p> : null;
  if (p.run && questsOf && onOpenQuest) return <PartyQuestline party={party} p={p} quests={questsOf(p.run.region)} regionTitle={regionTitle(p.run.region)} onOpenQuest={onOpenQuest} onBoss={onBoss} onAssist={onAssist} />;
  if (p.members.length < 2) return null;
  const me = p.members.find((m) => m.you);
  const region = regionTitle(p.region);
  const where = region ? null : me?.leader ? "Pick the party's region on the map" : "The leader is picking a region";
  if (me?.leader) {
    const waiting = p.members.filter((m) => !m.leader && !m.ready).map((m) => m.name);
    const canStart = everyoneReady(p) && Boolean(p.region);
    return (
      <div className="mq-party-mark" data-testid="party-mark">
        {canStart
          ? <>
              <button type="button" className="mq-party-mark__word" disabled={busy} onClick={() => void act({ action: "start", mode })}>
                <Compass state="start" />✕ START
              </button>
              <span className="mq-party-mode" role="group" aria-label="How quests are handed out">
                <button type="button" aria-pressed={mode === "pick"} onClick={() => setMode("pick")}>☝ Pick</button>
                <button type="button" aria-pressed={mode === "shuffle"} onClick={() => setMode("shuffle")}>⇄ Shuffle</button>
              </span>
            </>
          : <>
              <Compass state="idle" />
              {everyoneReady(p)
                ? <p className="mq-party-mark__note" role="status">Everyone's ready</p>
                : <p className="mq-party-mark__note" role="status">Waiting for {waiting.join(" & ")} to be ready…</p>}
            </>}
        {where ? <p className="mq-party-mark__note">{where}</p> : null}
        {problem}
        {cancelled}
      </div>
    );
  }
  return (
    <div className="mq-party-mark" data-testid="party-mark">
      <button type="button" className="mq-party-mark__word" aria-pressed={Boolean(me?.ready)} disabled={busy} onClick={() => void act({ action: "ready", ready: !me?.ready })}>
        <Compass state={me?.ready ? "ready" : "idle"} />{me?.ready ? "READY ✓" : "READY?"}
      </button>
      {where ? <p className="mq-party-mark__note">{where}</p> : null}
      {me?.ready ? <p className="mq-party-mark__note">Waiting for the leader · press again to cancel</p> : null}
      {problem}
      {cancelled}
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

/**
 * C3: the party questline card (bottom-right of the map, where the READY mark was). Each member claims one quest,
 * solves it alone, then claims another. Clears count in the leader's world; the boss fight together is C4.
 */
function PartyQuestline({ party, p, quests, regionTitle, onOpenQuest, onBoss, onAssist }: {
  party: PartyApi; p: Party; quests: PartyQuestInfo[]; regionTitle: string | null; onOpenQuest: (id: string) => void;
  onBoss?: (action: BossAction, bossId: string) => void;
  onAssist?: (quest: string) => Promise<string | null>;
}) {
  const { busy, act, message } = party;
  const me = p.members.find((m) => m.you);
  const leader = p.members.find((m) => m.leader);
  const claims = p.run?.claims ?? [];
  const byQuest = new Map(claims.map((c) => [c.quest, c]));
  const normal = quests.filter((q) => !q.isBoss);
  const boss = quests.find((q) => q.isBoss);
  const cleared = normal.filter((q) => byQuest.get(q.id)?.cleared).length;
  // Assist: once your own quest is done (no unfinished claim), join a teammate's quest in the shared editor.
  const assists = p.assists ?? [];
  const busyMine = claims.some((c) => c.you && !c.cleared);
  const memberIds = new Set(p.members.map((m) => m.id));
  const assistable = (c: { you: boolean; cleared: boolean; memberId: string }) => !c.you && !c.cleared && memberIds.has(c.memberId);
  const canAssist = Boolean(onAssist) && !busyMine && claims.some(assistable);
  const [assistProblem, setAssistProblem] = useState<string | null>(null);
  const [joining, setJoining] = useState<string | null>(null);
  // Claiming while you help someone takes you out of their editor: ask first.
  const helpingRoom = assists.find((a) => a.you === "helper") ?? null;
  const [confirmClaim, setConfirmClaim] = useState<string | null>(null);
  const assist = async (quest: string) => {
    if (!onAssist) return;
    setJoining(quest);
    setAssistProblem(null);
    try { setAssistProblem(await onAssist(quest)); } finally { setJoining(null); }
  };
  // Folded by default on phones, where the card would cover the map.
  const [open, setOpen] = useState(true);
  useEffect(() => { if (window.matchMedia("(max-width: 639px)").matches) setOpen(false); }, []);
  // A boss fight you haven't joined: fold, so the boss toast (Join) has room above the card.
  const waitingFight = p.boss && p.boss.status === "fighting" && p.boss.you === "out" ? p.boss.bossId : null;
  useEffect(() => { if (waitingFight) setOpen(false); }, [waitingFight]);
  // A refused move (e.g. a locked quest) unfolds the card so the reason is seen.
  useEffect(() => { if (message?.tone === "warn") setOpen(true); }, [message]);
  return (
    <section className="mq-party-run" data-testid="party-questline" aria-label="Party questline">
      <header className="mq-party-run__head">
        <button type="button" className="mq-party-run__toggle" aria-expanded={open} aria-controls="party-run-body" onClick={() => setOpen((v) => !v)}>
          <b>✕ Party questline</b><span aria-hidden="true">{open ? "▾" : "▸"}</span>
        </button>
        <span>{regionTitle ?? p.run?.region} · {cleared} of {normal.length} cleared</span>
        {open ? <span className="mq-party-run__world">Counts in {me?.leader ? "your" : `${leader?.name ?? "the leader"}'s`} world</span> : null}
      </header>
      <div id="party-run-body" hidden={!open} className="mq-party-run__body">
      <ol className="mq-party-run__list">
        {normal.map((quest) => {
          const claim = byQuest.get(quest.id);
          const room = claim && !claim.cleared ? assists.find((a) => a.quest === quest.id) : undefined;
          return (
            <li key={quest.id} className="mq-party-run__row" data-testid="party-quest" data-quest={quest.id}>
              <span className="mq-party-run__label">{quest.label}</span>
              <span className="mq-party-run__title">{quest.title}</span>
              <span className="mq-party-run__state">
                {!claim ? (
                  confirmClaim === quest.id && helpingRoom ? (
                    <span className="mq-party-run__confirm" role="alert">
                      <span>Claiming {quest.label} takes you out of {helpingRoom.ownerName}&apos;s editor.</span>
                      <button type="button" className="mq-party-link" disabled={busy} onClick={() => { setConfirmClaim(null); void act({ action: "claim", quest: quest.id }).then((r) => { if (r === "ok") onOpenQuest(quest.id); }); }}>Claim {quest.label}</button>
                      <button type="button" className="mq-party-link" onClick={() => setConfirmClaim(null)}>Keep helping</button>
                    </span>
                  ) : (
                    <button type="button" className="mq-party-link" disabled={busy} onClick={() => (helpingRoom ? setConfirmClaim(quest.id) : void act({ action: "claim", quest: quest.id }))} aria-label={`Claim ${quest.label}: ${quest.title}`}>Claim</button>
                  )
                ) : claim.cleared ? (
                  <>
                    <span className="mq-party-chip mq-party-chip--ok">✓ {claim.you ? "You" : claim.name}</span>
                    {claim.you ? <button type="button" className="mq-party-link" onClick={() => onOpenQuest(quest.id)} aria-label={`Replay ${quest.label}`}>↺ Replay</button> : null}
                  </>
                ) : claim.you ? (
                  <>
                    {room?.helpers.length ? <span className="mq-party-chip mq-party-chip--wait">✚ {room.helpers.map((h) => h.name).join(" & ")} helping</span> : null}
                    <button type="button" className="mq-btn mq-btn--primary mq-notch mq-party-run__go" onClick={() => onOpenQuest(quest.id)}>Open my quest</button>
                    {room ? null : <button type="button" className="mq-party-link" disabled={busy} onClick={() => void act({ action: "unclaim", quest: quest.id })} aria-label={`Release ${quest.label}`}>Release</button>}
                  </>
                ) : (
                  <>
                    <span className="mq-party-chip mq-party-chip--wait">✎ {claim.name}{room?.helpers.length ? ` · ${room.helpers.map((h) => (h.you ? "you" : h.name)).join(" & ")} helping` : ""}</span>
                    {room?.you === "helper" ? (
                      <button type="button" className="mq-btn mq-btn--primary mq-notch mq-party-run__go" onClick={() => onOpenQuest(quest.id)} aria-label={`Back to ${claim.name}'s editor`}>Back to editor</button>
                    ) : canAssist && assistable(claim) ? (
                      (room?.helpers.length ?? 0) >= MAX_HELPERS
                        ? <span className="mq-party-chip mq-party-chip--wait">Full · {MAX_HELPERS} helping</span>
                        : <button type="button" className="mq-btn mq-btn--secondary mq-notch mq-party-run__go" disabled={joining !== null} onClick={() => void assist(quest.id)} aria-label={`Assist ${claim.name}`}>{joining === quest.id ? "Joining…" : "✚ Assist"}</button>
                    ) : null}
                  </>
                )}
              </span>
            </li>
          );
        })}
        {boss ? (
          <li className="mq-party-run__row mq-party-run__row--boss" data-testid="party-boss">
            <span className="mq-party-run__label">Boss</span>
            <span className="mq-party-run__title">{boss.title}</span>
            <span className="mq-party-run__state">
              <BossRowState p={p} bossId={boss.id} gateOpen={cleared === normal.length} total={normal.length} leader={Boolean(me?.leader)} onBoss={onBoss} busy={busy} />
            </span>
          </li>
        ) : null}
      </ol>
      {canAssist ? <p className="mq-party-run__note" data-testid="assist-note">Your quest is done. Assist a teammate: you join their editor, they keep the Submit and the rewards.</p> : null}
      {assistProblem ? <p className="mq-party-run__note is-warn" role="alert">{assistProblem}</p> : null}
      {message ? <p className={`mq-party-run__note${message.tone === "warn" ? " is-warn" : ""}`} role={message.tone === "warn" ? "alert" : "status"} data-testid="party-run-notice">{message.text}</p> : null}
      {me?.leader ? <button type="button" className="mq-party-link mq-party-run__end" disabled={busy} onClick={() => void act({ action: "end_run" })}>End questline</button> : null}
      </div>
    </section>
  );
}

function BossRowState({ p, bossId, gateOpen, total, leader, onBoss, busy }: {
  p: Party; bossId: string; gateOpen: boolean; total: number; leader: boolean; busy: boolean; onBoss?: (action: BossAction, bossId: string) => void;
}) {
  const fight = p.boss && p.boss.bossId === bossId ? p.boss : null;
  if (!gateOpen) return <span className="mq-party-chip mq-party-chip--wait">🔒 Clear all {total}</span>;
  if (fight?.status === "won") return <span className="mq-party-chip mq-party-chip--ok">✓ Boss defeated</span>;
  if (fight && onBoss) {
    return fight.you === "joined"
      ? <button type="button" className="mq-btn mq-btn--primary mq-notch mq-party-run__go" onClick={() => onBoss("open", bossId)}>⚔ Open the fight</button>
      : <button type="button" className="mq-btn mq-btn--primary mq-notch mq-party-run__go" disabled={busy} onClick={() => onBoss("join", bossId)}>⚔ Join the fight</button>;
  }
  // The ready room card (components/party/boss-gate.tsx) handles Ready; here: the count, and the leader's override.
  const gate = p.gate;
  const ready = gate ? gate.members.filter((m) => m.ready).length : 0;
  return (
    <>
      <span className="mq-party-chip mq-party-chip--ok">⚔ Gate open{gate ? ` · ${ready} of ${gate.members.length} ready` : ""}</span>
      {leader && onBoss ? <button type="button" className="mq-party-link" disabled={busy} onClick={() => onBoss("start", bossId)}>Start anyway</button> : null}
    </>
  );
}

/** C4: the boss fight invite for members, in the level-up toast's style. */
export function PartyBossToast({ party, bossTitle, onBoss }: { party: PartyApi; bossTitle: (id: string) => string; onBoss: (action: BossAction, bossId: string) => void }) {
  const [dismissed, setDismissed] = useState<string | null>(null);
  const p = party.state?.party;
  const fight = p?.boss;
  if (!p || !fight || fight.status !== "fighting" || fight.you !== "out" || dismissed === fight.bossId) return null;
  const leader = p.members.find((m) => m.leader)?.name ?? "Your leader";
  return (
    <div className="mq-levelup-toast mq-party-invite mq-boss-toast" role="region" aria-label="Boss fight invite" data-testid="boss-toast">
      <p className="sr-only" role="status" aria-live="polite">Boss fight! {leader} is at the gate.</p>
      <div className="mq-loot" data-phase="hold">
        <span className="mq-loot__tile" aria-hidden="true"><PixelSprite name="sword" scale={4} /></span>
        <span className="mq-loot__bar">
          <span><b>Boss fight!</b> {leader} is at the gate of {bossTitle(fight.bossId)}</span>
          <span className="mq-loot__sub">Shared editor · everyone presses Submit</span>
          <span className="mq-party-invite__btns">
            <button type="button" className="mq-btn mq-btn--primary mq-notch" onClick={() => onBoss("join", fight.bossId)}>Join</button>
            <button type="button" className="mq-btn mq-btn--secondary mq-notch" onClick={() => setDismissed(fight.bossId)}>Not now</button>
          </span>
        </span>
      </div>
    </div>
  );
}
