"use client";

import { useEffect, useRef } from "react";
import { PING_KINDS, type PingKind } from "../../lib/party-boss";
import type { AssistPerson, AssistSyncResponse, AssistView } from "../../lib/party-assist";
import { lostFor, SharedEditor, useSharedRoom } from "./shared-editor";

/**
 * Assist: a teammate's quest in the shared editor (same engine as the boss fight). The owner keeps Submit and the
 * rewards (their Submit sends the shared text through /api/run); helpers edit, ping and Run basic in their own
 * browser. Loaded on demand with CodeMirror + Yjs.
 */
export default function AssistTogether({ partyId, myName, onText, onView, onClosed }: {
  partyId: string;
  myName: string;
  /** The shared text: the page's code (Run basic, and the owner's Submit). */
  onText: (text: string) => void;
  onView?: (view: AssistView | null) => void;
  /** The room closed (stopped, left, cleared or the party changed). */
  onClosed: (by: "you" | "server") => void;
}) {
  const room = useSharedRoom<AssistView>({
    endpoint: "/api/party/assist", partyId, me: { name: myName }, onText,
    viewOf: (data) => (data as unknown as AssistSyncResponse).room ?? null,
    colorOf: (view) => view?.people.find((p) => p.you)?.color
  });
  const view = room.view;
  const line = useRef(1);
  const onViewRef = useRef(onView);
  onViewRef.current = onView;
  useEffect(() => { onViewRef.current?.(view); }, [view]);
  // Once loaded, a missing room means it closed.
  const loaded = useRef(false);
  const closedBy = useRef<"you" | "server">("server");
  const onClosedRef = useRef(onClosed);
  onClosedRef.current = onClosed;
  useEffect(() => {
    if (view) loaded.current = true;
    else if (loaded.current) onClosedRef.current(closedBy.current);
  }, [view]);

  const me = view?.people.find((p) => p.you);
  const owner = view?.people.find((p) => p.owner);
  const helpers = (view?.people ?? []).filter((p) => !p.owner);
  const helperNames = helpers.map((p) => p.name).join(" & ");
  const leave = () => { closedBy.current = "you"; void room.act({ action: "leave" }); };

  return (
    <div className="mq-boss-together" data-testid="assist-together">
      {me?.owner ? (
        <p className="mq-boss-banner is-good" data-testid="assist-banner">
          ✚ <b>{helpers.length ? `${helperNames} ${helpers.length === 1 ? "is" : "are"} helping.` : "Shared editor."}</b> You keep Submit and the rewards; everyone here edits the same code.
        </p>
      ) : (
        <p className="mq-boss-banner is-good" data-testid="assist-banner">
          ✚ <b>Assisting {owner?.name ?? "your teammate"} · only {owner?.name ?? "they"} can submit.</b> You get no rewards for this quest, and its hints and solution stay closed.
        </p>
      )}
      {room.message ? <p className="mq-boss-banner is-warn" role="status">{room.message}</p> : null}
      <div className="mq-boss-strip" data-testid="assist-party">
        <span className="mq-boss-who" aria-label={`In this editor: ${(view?.people ?? []).map((p) => p.you ? "you" : p.name).join(", ")}`}>
          {(view?.people ?? []).map((p) => <Stamp key={p.id} p={p} />)}
        </span>
        <span className="mq-boss-pings" role="group" aria-label="Ping the line your cursor is on">
          {(Object.keys(PING_KINDS) as PingKind[]).map((kind) => (
            <button key={kind} type="button" disabled={!view} onClick={() => room.ping(line.current, kind)}>{PING_KINDS[kind].icon} {PING_KINDS[kind].label}</button>
          ))}
        </span>
        {view ? <button type="button" className="mq-party-link" onClick={leave}>{me?.owner ? "Stop sharing" : "Leave"}</button> : null}
      </div>
      <div className="mq-editor-frame mq-panel mq-panel--oak mq-notch !p-2">
        <div className="mq-code-surface p-3" data-testid="code-surface">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--mq-textMuted)]">
            <span className="font-mono">solution.py · shared with {me?.owner ? helperNames || "your party" : owner?.name ?? "your teammate"}</span>
            <span>Tab/Shift+Tab indent · names show where everyone is typing</span>
          </div>
          {view ? <SharedEditor key={room.generation} fight={room} people={view.people} readOnly={false} onCursorLine={(n) => { line.current = n; }} /> : <p className="mq-boss-loading" role="status">Loading the shared code…</p>}
        </div>
      </div>
    </div>
  );
}

function Stamp({ p }: { p: AssistPerson }) {
  const lost = lostFor(p.lastSeenAgo);
  const label = lost ? `⚠ connection lost ${lost}` : p.owner ? "✎ owner · submits" : "✚ helping";
  return (
    <span className={`mq-boss-stamp${lost ? " is-off" : ""}`} style={{ ["--c" as string]: p.color }} data-testid="assist-person" data-name={p.name}>
      <i aria-hidden="true" />{p.you ? "You" : p.name} <small>{label}</small>
    </span>
  );
}
