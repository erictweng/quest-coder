"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { FRIEND_CODE_PARAM, friendLink, normalizeFriendCode, type FriendsState } from "../../lib/friends";
import { levelFromXp } from "../../lib/levels";
import { clampNotebookRect, rectToLayout } from "../../lib/notebook-layout";
import type { NotebookLayout } from "../../lib/progress";
import { isFriendsShortcut } from "../../lib/shortcuts";
import { PixelSprite } from "../medieval/sprites";
import { QuestJournal } from "../solve/quest-journal";
import type { PartyApi } from "../party/party";
import { PARTY_SIZE } from "../../lib/party";

export const FRIENDS_TABS = ["Friends", "Requests", "Add friend"] as const;
type FriendsTab = (typeof FRIENDS_TABS)[number];
const F_SHORTCUT_KEY = "quest-coder:f-shortcut";
const REFRESH_MS = 60_000;

type Action = { action: "request"; code: string } | { action: "accept" | "decline" | "remove"; id: string } | { action: "regenerate" };

/** Loads and changes the player's friends through /api/friends. */
function useFriends(signedIn: boolean) {
  const [state, setState] = useState<FriendsState | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; tone: "ok" | "warn" } | null>(null);

  const load = useCallback(async () => {
    if (!signedIn) { setState(null); return; }
    try {
      const response = await fetch("/api/friends", { cache: "no-store" });
      if (response.ok) setState(((await response.json()) as { friends: FriendsState }).friends);
    } catch { /* offline: keep what we have */ }
  }, [signedIn]);

  const act = useCallback(async (body: Action) => {
    setBusy(true);
    try {
      const response = await fetch("/api/friends", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json().catch(() => ({})) as { friends?: FriendsState; result?: string; message?: string; error?: string };
      if (data.friends) setState(data.friends);
      if (body.action === "request") setMessage(data.message ? { text: data.message, tone: data.result === "sent" || data.result === "accepted" ? "ok" : "warn" } : { text: data.error ?? "That didn't work. Try again.", tone: "warn" });
      else if (!response.ok) setMessage({ text: data.error ?? "That didn't work. Try again.", tone: "warn" });
      else if (data.result === "friend_limit" || data.result === "their_limit") setMessage({ text: data.result === "friend_limit" ? "Your friends list is full. Remove someone first." : "Their friends list is full.", tone: "warn" });
      return data.result ?? (response.ok ? "ok" : "error");
    } catch {
      setMessage({ text: "Can't reach the server. Check your connection.", tone: "warn" });
      return "error";
    } finally { setBusy(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);
  return { state, busy, message, setMessage, load, act };
}

/**
 * The Friends book (C1): opened from the Friends button on the map or with F. Same book as the Quest Notebook:
 * Friends (your list, waiting requests), Requests (accept/decline) and Add friend (your code and link, enter a code).
 */
export const OPEN_MAP_EVENT = "quest-coder:open-map";

export function Friends({ visible, signedIn, docked, party, openSignal = 0 }: {
  visible: boolean; signedIn: boolean; docked: boolean;
  /** Party invites from the friends list (C2). */
  party?: PartyApi;
  /** Bump to open the book on Friends (Co-op button, "+ Invite" seat). */
  openSignal?: number;
}) {
  const { state, busy, message, setMessage, load, act } = useFriends(signedIn);
  const [open, setOpen] = useState(false);
  const [openOnSignIn, setOpenOnSignIn] = useState(false);
  const [tab, setTab] = useState<FriendsTab>("Friends");
  const [layout, setLayout] = useState<NotebookLayout | undefined>(undefined);
  const [codeDraft, setCodeDraft] = useState("");
  const [shortcut, setShortcut] = useState(true);
  const dialogRef = useRef<HTMLElement | null>(null);
  const toggleRef = useRef<HTMLButtonElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const incoming = state?.incoming.length ?? 0;

  // /?friend=CODE opens the book on Add friend with the code filled in (after sign-in). Sending still takes a click.
  useEffect(() => {
    const url = new URL(window.location.href);
    const raw = url.searchParams.get(FRIEND_CODE_PARAM);
    if (raw === null) return;
    url.searchParams.delete(FRIEND_CODE_PARAM);
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    setCodeDraft(normalizeFriendCode(raw) ?? raw.slice(0, 12));
    setTab("Add friend");
    setOpenOnSignIn(true);
  }, []);
  // Guests sign in first (the book would cover the sign-in box on phones); then it opens with the code ready.
  useEffect(() => {
    if (!openOnSignIn || !signedIn) return;
    setOpenOnSignIn(false);
    setOpen(true);
  }, [openOnSignIn, signedIn]);

  useEffect(() => {
    try { if (window.localStorage.getItem(F_SHORTCUT_KEY) === "off") setShortcut(false); } catch { /* storage blocked */ }
  }, []);
  useEffect(() => {
    if (!openSignal) return;
    setTab("Friends");
    setOpen(true);
  }, [openSignal]);
  // The book lives on the map: opening it (F, Co-op, a link) pulls the map down on Home, so its toggle is there to
  // return focus to. Home listens for this event (components/hub/home-view.tsx).
  useEffect(() => { if (open) window.dispatchEvent(new Event(OPEN_MAP_EVENT)); }, [open]);
  const changeShortcut = (on: boolean) => {
    setShortcut(on);
    try { window.localStorage.setItem(F_SHORTCUT_KEY, on ? "on" : "off"); } catch { /* this visit only */ }
  };

  useEffect(() => {
    if (!visible || !shortcut) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (!isFriendsShortcut(event, event.target as HTMLElement | null)) return;
      event.preventDefault();
      setOpen((value) => !value);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible, shortcut]);

  // Fresh data when the book opens, and a quiet refresh for the request badge while the map is up.
  useEffect(() => { if (open) void load(); }, [open, load]);
  // First open: a slimmer book below the top bar (sign-in stays reachable) and above the Friends button.
  useEffect(() => {
    if (!open || layout) return;
    const vw = window.innerWidth, vh = window.innerHeight;
    const w = Math.min(600, vw - 24), top = 180, bottom = 132;
    setLayout(rectToLayout(clampNotebookRect({ x: vw - w - 20, y: top, w, h: Math.min(680, vh - top - bottom) }, vw, vh), vw, vh));
  }, [open, layout]);
  // Escape closes it wherever focus is (the map's own Escape also closes its cards).
  useEffect(() => {
    if (!open) return;
    const onEsc = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [open]);
  useEffect(() => {
    if (!visible || !signedIn) return;
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [visible, signedIn, load]);

  // Focus the active tab on open; give focus back to the button on close.
  useEffect(() => {
    if (!open) return;
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : toggleRef.current;
    window.requestAnimationFrame(() => tabRefs.current[FRIENDS_TABS.indexOf(tab)]?.focus());
    return () => { window.requestAnimationFrame(() => (back && back !== document.body && back.isConnected ? back : toggleRef.current)?.focus()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    const index = tabRefs.current.indexOf(event.target as HTMLButtonElement);
    if (index >= 0 && (event.key === "ArrowRight" || event.key === "ArrowLeft")) {
      event.preventDefault();
      const next = (index + (event.key === "ArrowRight" ? 1 : -1) + FRIENDS_TABS.length) % FRIENDS_TABS.length;
      setTab(FRIENDS_TABS[next]);
      tabRefs.current[next]?.focus();
      return;
    }
    if (event.key !== "Tab" || !dialogRef.current || !docked) return;
    const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])')];
    if (!focusable.length) return;
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }

  if (!visible) return null;
  const title = tab === "Friends" ? "Your friends" : tab === "Requests" ? "Friend requests" : "Add a friend";
  const subtitle = !signedIn ? "Sign in to add friends." : !state ? "Opening…"
    : `${state.friends.length} friend${state.friends.length === 1 ? "" : "s"}${incoming ? ` · ${incoming} new request${incoming === 1 ? "" : "s"}` : ""}`;

  return (
    <>
      <button
        ref={toggleRef}
        type="button"
        tabIndex={open && docked ? -1 : 0}
        className="mq-friends-toggle quest-notebook-toggle mq-btn mq-btn--primary mq-notch"
        aria-label={`${open ? "Close" : "Open"} friends${incoming ? `, ${incoming} new request${incoming === 1 ? "" : "s"}` : ""}`}
        aria-expanded={open}
        aria-controls="friends-book-dialog"
        aria-keyshortcuts={shortcut ? "F" : undefined}
        title={shortcut ? "Friends (F)" : "Friends"}
        data-testid="friends-toggle"
        onClick={() => setOpen((value) => !value)}
      >
        <span className="inline-flex items-center gap-2">
          <PixelSprite name="party" scale={2} />Friends
          {incoming ? <span className="mq-friends-count" aria-hidden="true">{incoming}</span> : null}
          {shortcut ? <kbd className="mq-kbd" aria-hidden="true">F</kbd> : null}
        </span>
      </button>

      {open ? (
        <QuestJournal
          dialogRef={dialogRef}
          onKeyDown={onKeyDown}
          idPrefix="friends-book"
          label="Friends"
          testId="friends-book"
          title={title}
          subtitle={subtitle}
          onClose={() => setOpen(false)}
          tabs={FRIENDS_TABS}
          activeTab={tab}
          tabRefs={tabRefs}
          onTab={(next) => { setTab(next as FriendsTab); setMessage(null); }}
          docked={docked}
          layout={layout}
          onLayoutCommit={setLayout}
          footer={
            <label className="mq-switch">
              <input type="checkbox" checked={shortcut} onChange={(event) => changeShortcut(event.target.checked)} />
              <span>Press <kbd className="mq-kbd mq-kbd--ink">F</kbd> on the map to open and close this book</span>
              <span className="mq-switch__state" aria-hidden="true">{shortcut ? "On" : "Off"}</span>
            </label>
          }
        >
          {!signedIn ? (
            <p className="mq-reading m-0 text-[var(--mq-ink)]">Sign in to add friends (top of the page). Your friends list is saved to your account, and friends are how you'll form a party.</p>
          ) : !state ? (
            <p className="mq-reading m-0 text-[var(--mq-inkMuted)]" role="status">Opening your friends book…</p>
          ) : tab === "Friends" ? (
            <FriendsPage state={state} busy={busy} act={act} onAdd={() => setTab("Add friend")} party={party} />
          ) : tab === "Requests" ? (
            <RequestsPage state={state} busy={busy} act={act} />
          ) : (
            <AddPage state={state} busy={busy} act={act} code={codeDraft} setCode={setCodeDraft} message={message} setMessage={setMessage} />
          )}
          {signedIn && state && tab !== "Add friend" && message ? <p className={`mq-reading mt-3 text-sm ${message.tone === "ok" ? "text-[var(--mq-inkEmerald)]" : "text-[var(--mq-inkRuby)]"}`} role="status">{message.text}</p> : null}
          {signedIn && state && tab === "Friends" && party?.message ? <p className={`mq-reading mt-3 text-sm ${party.message.tone === "ok" ? "text-[var(--mq-inkEmerald)]" : "text-[var(--mq-inkRuby)]"}`} role="status" data-testid="party-message">{party.message.text}</p> : null}
        </QuestJournal>
      ) : null}
    </>
  );
}

type PageProps = { state: FriendsState; busy: boolean; act: (body: Action) => Promise<string> };

function Avatar() {
  return <span className="mq-friend__av" aria-hidden="true"><PixelSprite name="knight" scale={3} /></span>;
}

function levelLine(xp: number) {
  const level = levelFromXp(xp);
  return `Lv ${level.level} · ${level.title}`;
}

const day = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
};

function FriendsPage({ state, busy, act, onAdd, party }: PageProps & { onAdd: () => void; party?: PartyApi }) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const p = party?.state?.party;
  const inParty = new Set(p?.members.filter((m) => !m.you).map((m) => m.name) ?? []);
  const invited = new Set(p?.invites.map((i) => i.name) ?? []);
  const seatsLeft = p ? PARTY_SIZE - p.members.length - p.invites.length : PARTY_SIZE - 1;
  const me = p?.members.find((m) => m.you);
  return (
    <div className="grid gap-3 text-[var(--mq-ink)]">
      {p && party ? (
        <section aria-labelledby="book-party-h" data-testid="book-party">
          <h3 id="book-party-h" className="mq-book-h">Party <small>{p.members.length} of {PARTY_SIZE}</small>
            <button type="button" className="mq-party-link" disabled={party.busy} onClick={() => void party.act({ action: "leave" })}>Leave party</button>
          </h3>
          <ul className="m-0 grid list-none gap-2 p-0" aria-label="Party">
            {p.members.map((m) => (
              <li key={m.id} className="mq-friend" data-testid="book-party-row">
                <Avatar />
                <span className="min-w-0">
                  <b className="mq-friend__name">{m.name}{m.you ? " (you)" : ""}</b>
                  <span className="mq-friend__sub"><span className={`mq-friend__dot${m.online ? " is-on" : ""}`} aria-hidden="true" />{m.online ? "Online" : "Offline"} · {levelLine(m.xp)}</span>
                </span>
                {m.leader ? <span className="mq-party-chip mq-party-chip--lead">♛ Leader</span>
                  : p.run ? <span className="mq-party-chip mq-party-chip--wait">In the questline</span>
                  : m.ready ? <span className="mq-party-chip mq-party-chip--ok">✓ Ready</span>
                  : <span className="mq-party-chip mq-party-chip--wait">… Not ready</span>}
                {me?.leader && !m.you
                  ? <button type="button" className="mq-btn mq-btn--secondary mq-notch" disabled={party.busy} aria-label={`Remove ${m.name} from party`} onClick={() => void party.act({ action: "kick", member: m.id })}>Remove from party</button>
                  : <span aria-hidden="true" />}
              </li>
            ))}
            {p.invites.map((i) => (
              <li key={`i-${i.id}`} className="mq-friend mq-friend--invite">
                <Avatar />
                <span className="min-w-0"><b className="mq-friend__name">{i.name}</b><span className="mq-friend__sub">✉ Invited · waiting</span></span>
                <span aria-hidden="true" />
                <button type="button" className="mq-btn mq-btn--secondary mq-notch" disabled={party.busy} aria-label={`Cancel invite to ${i.name}`} onClick={() => void party.act({ action: "cancel_invite", id: i.id })}>Cancel</button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {p && party ? <h3 className="mq-book-h">Friends <small>{state.friends.length}</small></h3> : null}
      {state.friends.length === 0 ? (
        <div className="mq-friend mq-friend--empty">
          <p className="mq-reading m-0">No friends yet. Share your friend code, or enter theirs.</p>
          <button type="button" className="mq-btn mq-btn--primary mq-notch !min-h-[40px] !px-4 !py-1 text-sm" onClick={onAdd}>Add a friend</button>
        </div>
      ) : (
        <ul className="m-0 grid list-none gap-2 p-0" aria-label="Friends">
          {state.friends.map((friend) => (
            <li key={friend.id} className="mq-friend" data-testid="friend-row">
              <Avatar />
              <span className="min-w-0">
                <b className="mq-friend__name">{friend.name}</b>
                <span className="mq-friend__sub"><span className={`mq-friend__dot${friend.online ? " is-on" : ""}`} aria-hidden="true" />{friend.online ? "Online" : "Offline"} · {levelLine(friend.xp)}{friend.since ? ` · friends since ${day(friend.since)}` : ""}</span>
              </span>
              {party ? (
                inParty.has(friend.name) ? <span className="mq-friend__sub">In your party</span>
                : invited.has(friend.name) ? <span className="mq-friend__sub">Invited</span>
                : seatsLeft <= 0 ? <span className="mq-friend__sub">Party full</span>
                : <button type="button" className="mq-btn mq-btn--primary mq-notch" disabled={party.busy} aria-label={`Invite ${friend.name} to your party`} onClick={() => void party.act({ action: "invite", friend: friend.id })}>Party</button>
              ) : null}
              {confirming === friend.id ? (
                <span className="mq-friend__actions">
                  <button type="button" className="mq-btn mq-btn--secondary mq-notch" disabled={busy} onClick={async () => { await act({ action: "remove", id: friend.id }); setConfirming(null); }}>Remove {friend.name} as a friend</button>
                  <button type="button" className="mq-btn mq-btn--secondary mq-notch" onClick={() => setConfirming(null)}>Keep</button>
                </span>
              ) : (
                <button type="button" className="mq-btn mq-btn--secondary mq-notch" aria-label={`Remove ${friend.name} as a friend`} onClick={() => setConfirming(friend.id)}>Remove friend</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {state.outgoing.length ? (
        <>
          <p className="mq-friend__head">Waiting for them to accept</p>
          <ul className="m-0 grid list-none gap-2 p-0" aria-label="Sent requests">
            {state.outgoing.map((request) => (
              <li key={request.id} className="mq-friend" data-testid="outgoing-row">
                <Avatar />
                <span className="min-w-0"><b className="mq-friend__name">{request.name}</b><span className="mq-friend__sub">Request sent {day(request.at)}</span></span>
                <button type="button" className="mq-btn mq-btn--secondary mq-notch" disabled={busy} aria-label={`Cancel request to ${request.name}`} onClick={() => void act({ action: "remove", id: request.id })}>Cancel</button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

function RequestsPage({ state, busy, act }: PageProps) {
  if (!state.incoming.length) return <p className="mq-reading m-0 text-[var(--mq-ink)]">No friend requests right now. When someone enters your code, they'll show up here.</p>;
  return (
    <ul className="m-0 grid list-none gap-2 p-0 text-[var(--mq-ink)]" aria-label="Friend requests">
      {state.incoming.map((request) => (
        <li key={request.id} className="mq-friend" data-testid="incoming-row">
          <Avatar />
          <span className="min-w-0"><b className="mq-friend__name">{request.name}</b><span className="mq-friend__sub">{levelLine(request.xp)} · asked {day(request.at)}</span></span>
          <span className="mq-friend__actions">
            <button type="button" className="mq-btn mq-btn--primary mq-notch" disabled={busy} aria-label={`Accept ${request.name}`} onClick={() => void act({ action: "accept", id: request.id })}>Accept</button>
            <button type="button" className="mq-btn mq-btn--secondary mq-notch" disabled={busy} aria-label={`Decline ${request.name}`} onClick={() => void act({ action: "decline", id: request.id })}>Decline</button>
          </span>
        </li>
      ))}
    </ul>
  );
}

function AddPage({ state, busy, act, code, setCode, message, setMessage }: PageProps & {
  code: string; setCode: (value: string) => void;
  message: { text: string; tone: "ok" | "warn" } | null; setMessage: (value: { text: string; tone: "ok" | "warn" } | null) => void;
}) {
  const [copied, setCopied] = useState<"" | "code" | "link">("");
  const [renewing, setRenewing] = useState(false);
  const link = typeof window === "undefined" ? "" : friendLink(window.location.origin, state.code);
  const copy = async (what: "code" | "link") => {
    try { await navigator.clipboard.writeText(what === "code" ? state.code : link); setCopied(what); }
    catch { setMessage({ text: "Couldn't copy. Select the code and copy it by hand.", tone: "warn" }); }
  };
  const valid = normalizeFriendCode(code);
  return (
    <div className="grid gap-3 text-[var(--mq-ink)]">
      <p className="mq-friend__head">Your friend code</p>
      <p className="mq-friend-code" data-testid="my-friend-code" aria-label={`Your friend code: ${state.code.split("").join(" ")}`}>{state.code}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="mq-btn mq-btn--secondary mq-notch !min-h-[40px] !px-3 !py-1 text-sm" onClick={() => void copy("link")}>Copy invite link</button>
        <button type="button" className="mq-btn mq-btn--secondary mq-notch !min-h-[40px] !px-3 !py-1 text-sm" onClick={() => void copy("code")}>Copy code</button>
        {renewing ? (
          <>
            <button type="button" className="mq-btn mq-btn--secondary mq-notch !min-h-[40px] !px-3 !py-1 text-sm" disabled={busy} onClick={async () => { await act({ action: "regenerate" }); setRenewing(false); setCopied(""); }}>Yes, new code</button>
            <button type="button" className="mq-btn mq-btn--secondary mq-notch !min-h-[40px] !px-3 !py-1 text-sm" onClick={() => setRenewing(false)}>Keep this one</button>
          </>
        ) : (
          <button type="button" className="mq-btn mq-btn--secondary mq-notch !min-h-[40px] !px-3 !py-1 text-sm" onClick={() => setRenewing(true)}>New code</button>
        )}
      </div>
      <p className="mq-reading m-0 text-sm text-[var(--mq-inkMuted)]" role="status">
        {renewing ? "Your old code and link stop working. Friends you already have stay." : copied === "link" ? "Invite link copied." : copied === "code" ? "Code copied." : "Anyone with your code or link can send you a request. You choose whether to accept."}
      </p>

      <form
        className="grid gap-2"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!valid) { setMessage({ text: "Codes look like ABCD-2345: 8 letters and numbers.", tone: "warn" }); return; }
          const result = await act({ action: "request", code: valid });
          if (result === "sent" || result === "accepted") setCode("");
        }}
      >
        <label htmlFor="friend-code-input" className="mq-friend__head">Add a friend by code</label>
        <div className="flex flex-wrap gap-2">
          <input
            id="friend-code-input"
            className="mq-friend-input"
            value={code}
            onChange={(event) => { setCode(event.target.value.toUpperCase()); setMessage(null); }}
            placeholder="ABCD-2345"
            maxLength={12}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-describedby="friend-code-status"
          />
          <button type="submit" className="mq-btn mq-btn--primary mq-notch !min-h-[40px] !px-4 !py-1 text-sm" disabled={busy || !code.trim()}>Send request</button>
        </div>
        <p id="friend-code-status" className={`mq-reading m-0 min-h-[1.5em] text-sm ${message?.tone === "ok" ? "text-[var(--mq-inkEmerald)]" : "text-[var(--mq-inkRuby)]"}`} role="status" data-testid="friend-request-status">{message?.text ?? ""}</p>
      </form>
    </div>
  );
}
