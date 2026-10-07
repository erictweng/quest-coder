"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { indentWithTab, defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { indentUnit, syntaxHighlighting, HighlightStyle, bracketMatching } from "@codemirror/language";
import { python } from "@codemirror/lang-python";
import { EditorState, RangeSetBuilder, StateEffect, StateField } from "@codemirror/state";
import { Decoration, EditorView, GutterMarker, WidgetType, drawSelection, gutter, highlightActiveLine, keymap, lineNumbers, type DecorationSet } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import * as Y from "yjs";
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate } from "y-protocols/awareness";
import { yCollab } from "y-codemirror.next";
import {
  BOSS_HEARTBEAT_MS, BOSS_POLL_MS, DOC_TEXT, LOST_AFTER_MS, PING_KINDS, SYNC_MS,
  type BossSyncResponse, type BossView, type PingKind
} from "../../lib/party-boss";
import { partyTopic } from "../../lib/party";
import { hasGap, nextSince } from "../../lib/shared-doc";

const REMOTE = "remote";
const toB64 = (bytes: Uint8Array) => { let s = ""; for (const b of bytes) s += String.fromCharCode(b); return btoa(s); };
const fromB64 = (data: string) => Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
/** Edits rejected by the server: our copy is rebuilt from the server's. */
const RESET_RESULTS = new Set(["too_long", "bad_update", "grading", "finished"]);

export type BossFight = {
  view: BossView | null;
  doc: Y.Doc;
  awareness: Awareness;
  /** Bumps when the local copy was rebuilt (the editor remounts). */
  generation: number;
  message: string | null;
  ping: (line: number, kind: PingKind) => void;
  post: (action: "join" | "leave") => Promise<void>;
  /** C4b: Submit (on) or take it back, on the version the server has after our pending edits. */
  submit: (on: boolean) => Promise<void>;
  vote: (memberId: string, on: boolean) => Promise<void>;
};

/** One shared document over the server relay (the boss fight and Assist rooms use the same engine). */
export type SharedRoom<V> = {
  view: V | null;
  doc: Y.Doc;
  awareness: Awareness;
  generation: number;
  message: string | null;
  ping: (line: number, kind: PingKind) => void;
  /** POST another action to the room's endpoint; adopts the view in the answer. Returns the result code. */
  act: (body: Record<string, unknown>) => Promise<string>;
  /** Wait for our edits to reach the server. */
  settle: () => Promise<void>;
  /** The latest view, readable right after a sync (React state only updates on the next render). */
  latest: { current: V | null };
};
type SyncAnswer = { result: string; message?: string | null; updates: Array<{ seq: number; data: string }>; awareness: Array<{ id: string; data: string }> };

/**
 * A shared document over the server relay: local Yjs updates and our awareness are sent every SYNC_MS while
 * typing; what's new comes back in the same response. Realtime pings on `party:<id>` trigger a sync; without
 * Realtime we poll every BOSS_POLL_MS. `viewOf` picks the room's view out of an answer; `colorOf` our colour.
 */
export function useSharedRoom<V>({ endpoint, partyId, me, onText, viewOf, colorOf }: {
  endpoint: string;
  partyId: string;
  me: { name: string } | null;
  onText: (text: string) => void;
  viewOf: (data: Record<string, unknown>) => V | null;
  colorOf: (view: V | null) => string | undefined;
}): SharedRoom<V> {
  const [generation, setGeneration] = useState(0);
  const [view, setView] = useState<V | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const docRef = useRef<{ doc: Y.Doc; awareness: Awareness } | null>(null);
  const latest = useRef<V | null>(null);
  if (!docRef.current) { const doc = new Y.Doc(); docRef.current = { doc, awareness: new Awareness(doc) }; }
  const sync = useRef({ since: 0, pending: [] as string[], awarenessDirty: true, ping: null as null | { line: number; kind: PingKind }, inFlight: false, again: false, resyncing: false, warned: false });
  const onTextRef = useRef(onText);
  onTextRef.current = onText;
  const viewOfRef = useRef(viewOf);
  viewOfRef.current = viewOf;

  const flush = useCallback(async () => {
    const s = sync.current;
    if (s.inFlight) { s.again = true; return; }
    s.inFlight = true;
    const { doc, awareness } = docRef.current!;
    const updates = s.pending.splice(0);
    const sentAwareness = s.awarenessDirty;
    s.awarenessDirty = false;
    const ping = s.ping; s.ping = null;
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync", since: s.since, ...(updates.length ? { updates: mergeB64(updates) } : {}), ...(sentAwareness ? { awareness: toB64(encodeAwarenessUpdate(awareness, [doc.clientID])) } : {}), ...(ping ? { ping } : {}) })
      });
      const data = await response.json().catch(() => null) as (SyncAnswer & Record<string, unknown>) | null;
      if (!response.ok || !data) {
        // Keep the edits for the next try.
        s.pending.unshift(...updates);
        if (sentAwareness) s.awarenessDirty = true;
        if (response.status === 429) setMessage("Too many edits at once. Slow down a moment.");
        return;
      }
      if (updates.length && RESET_RESULTS.has(data.result)) {
        // Our edit was refused: rebuild our copy from the server's full document.
        const fresh = new Y.Doc();
        const freshAwareness = new Awareness(fresh);
        freshAwareness.setLocalState(awareness.getLocalState());
        for (const u of data.updates) Y.applyUpdate(fresh, fromB64(u.data), REMOTE);
        awareness.destroy(); doc.destroy();
        docRef.current = { doc: fresh, awareness: freshAwareness };
        s.since = Math.max(0, ...data.updates.map((u) => u.seq));
        s.pending = [];
        s.resyncing = false;
        setGeneration((g) => g + 1);
      } else {
        for (const u of data.updates) Y.applyUpdate(doc, fromB64(u.data), REMOTE);
        // A seq gap (an update that arrived before one it depends on) is healed by one full fetch, right away.
        const next = nextSince({ since: s.since, received: data.updates, gap: hasGap(doc), resyncing: s.resyncing });
        s.since = next.since;
        s.resyncing = next.resync;
        if (next.resync) {
          if (!s.warned) { s.warned = true; console.warn("Shared editor: an update is missing from the log (seq gap); fetching the whole log once."); }
          s.again = true;
        }
      }
      for (const a of data.awareness) { try { applyAwarenessUpdate(docRef.current!.awareness, fromB64(a.data), REMOTE); } catch { /* stale */ } }
      setMessage(data.result === "ok" ? null : data.message ?? null);
      const next = viewOfRef.current(data);
      latest.current = next;
      setView(next);
      onTextRef.current(docRef.current!.doc.getText(DOC_TEXT).toString());
    } catch {
      s.pending.unshift(...updates);
      if (sentAwareness) s.awarenessDirty = true;
    } finally {
      s.inFlight = false;
      if (s.again) { s.again = false; void flush(); }
    }
  }, [endpoint]);

  // Local edits and cursor moves → queue; send every SYNC_MS while something is waiting.
  useEffect(() => {
    const { doc, awareness } = docRef.current!;
    const onUpdate = (update: Uint8Array, origin: unknown) => {
      if (origin === REMOTE) return;
      sync.current.pending.push(toB64(update));
      onTextRef.current(doc.getText(DOC_TEXT).toString());
    };
    const onAwareness = (_: unknown, origin: unknown) => { if (origin === "local") sync.current.awarenessDirty = true; };
    doc.on("update", onUpdate);
    awareness.on("update", onAwareness);
    return () => { doc.off("update", onUpdate); awareness.off("update", onAwareness); };
  }, [generation]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const s = sync.current;
      if (s.pending.length || s.awarenessDirty || s.ping) void flush();
    }, SYNC_MS);
    const beat = window.setInterval(() => { if (document.visibilityState === "visible") void flush(); }, live ? BOSS_HEARTBEAT_MS : BOSS_POLL_MS);
    void flush();
    return () => { window.clearInterval(timer); window.clearInterval(beat); };
  }, [flush, live]);

  // Our name and colour for the others' cursors.
  const color = colorOf(view);
  useEffect(() => {
    if (!color || !me) return;
    docRef.current!.awareness.setLocalStateField("user", { name: me.name, color, colorLight: `${color}33` });
  }, [color, me?.name, generation, me]);

  // Realtime: an empty ping on the party topic means "something changed".
  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key || !partyId) { setLive(false); return; }
    let cancelled = false;
    let cleanup = () => undefined as void;
    void (async () => {
      const { createClient } = await import("@supabase/supabase-js");
      if (cancelled) return;
      const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
      const channel = client.channel(partyTopic(partyId)).on("broadcast", { event: "changed" }, () => { void flush(); })
        .subscribe((status) => { if (!cancelled) setLive(status === "SUBSCRIBED"); });
      cleanup = () => { void client.removeChannel(channel); };
      if (cancelled) cleanup();
    })().catch(() => setLive(false));
    return () => { cancelled = true; cleanup(); };
  }, [partyId, flush]);

  const ping = useCallback((line: number, kind: PingKind) => { sync.current.ping = { line, kind }; void flush(); }, [flush]);
  const act = useCallback(async (body: Record<string, unknown>) => {
    const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await response.json().catch(() => null) as (SyncAnswer & Record<string, unknown>) | null;
    if (data) { const next = viewOfRef.current(data); latest.current = next; setView(next); setMessage(data.result === "ok" ? null : data.message ?? null); }
    if (!response.ok && !data) setMessage("That didn't work. Try again.");
    void flush();
    return data?.result ?? "error";
  }, [endpoint, flush]);
  const settle = useCallback(async () => {
    for (let i = 0; i < 40 && (sync.current.inFlight || sync.current.pending.length); i += 1) {
      if (!sync.current.inFlight) await flush(); else await new Promise((r) => setTimeout(r, 50));
    }
    await flush();
  }, [flush]);

  return { view, doc: docRef.current.doc, awareness: docRef.current.awareness, generation, message, ping, act, settle, latest };
}

/** The shared boss document (C4) over the room engine. */
export function useBossFight(partyId: string, me: { name: string } | null, onText: (text: string) => void): BossFight {
  const room = useSharedRoom<BossView>({
    endpoint: "/api/party/boss", partyId, me, onText,
    viewOf: (data) => (data as unknown as BossSyncResponse).boss ?? null,
    colorOf: (view) => view?.fighters.find((f) => f.you)?.color
  });
  const { act, settle, latest } = room;
  const post = useCallback(async (action: "join" | "leave") => { await act({ action }); }, [act]);
  const submit = useCallback(async (on: boolean) => {
    const localDate = new Date().toLocaleDateString("en-CA");
    await settle();
    // If someone else's edit lands first, the server answers "stale": read the change, then Submit again.
    await act({ action: "submit", head: latest.current?.head ?? 0, on, localDate });
  }, [act, settle, latest]);
  const vote = useCallback(async (memberId: string, on: boolean) => { await act({ action: "vote", member: memberId, on }); }, [act]);
  return { view: room.view, doc: room.doc, awareness: room.awareness, generation: room.generation, message: room.message, ping: room.ping, post, submit, vote };
}

/** Several queued Yjs updates → one (smaller requests). */
function mergeB64(updates: string[]): string[] {
  if (updates.length < 2) return updates;
  return [toB64(Y.mergeUpdates(updates.map(fromB64)))];
}

/* ── CodeMirror 6, styled like our dark editor ── */
const highlight = HighlightStyle.define([
  { tag: [tags.keyword, tags.controlKeyword, tags.definitionKeyword, tags.moduleKeyword], color: "#F2C14E" },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName), tags.className], color: "#7FB2F0" },
  { tag: [tags.number, tags.bool, tags.null], color: "#C29BF0" },
  { tag: [tags.string], color: "#5FD383" },
  { tag: [tags.comment], color: "#9A948A", fontStyle: "italic" }
]);
const theme = EditorView.theme({
  "&": { backgroundColor: "#15141A", color: "#E8E4DA", fontSize: "14px", height: "100%" },
  ".cm-content": { fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", lineHeight: "24px", caretColor: "#F2C14E", fontVariantLigatures: "none" },
  ".cm-gutters": { backgroundColor: "#15141A", color: "#9A948A", border: "none", fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" },
  ".cm-activeLine": { backgroundColor: "rgba(242, 193, 78, 0.06)" },
  ".cm-activeLineGutter": { backgroundColor: "transparent", color: "#E8E4DA" },
  "&.cm-focused": { outline: "2px solid #F2C14E", outlineOffset: "2px" },
  ".cm-cursor": { borderLeftColor: "#F2C14E", borderLeftWidth: "2px" },
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": { backgroundColor: "rgba(127, 178, 240, 0.25) !important" },
  ".cm-ySelectionInfo": { fontFamily: "var(--mq-font, sans-serif)", fontSize: "11px", fontWeight: "700", color: "#17151C", opacity: "1", padding: "0 4px", top: "-1.2em" },
  ".cm-scroller": { overflow: "auto" }
}, { dark: true });

type PingMark = { line: number; icon: string; text: string; color: string };
const setPings = StateEffect.define<PingMark[]>();
class PingGutter extends GutterMarker {
  constructor(readonly mark: PingMark) { super(); }
  toDOM() { const el = document.createElement("span"); el.className = "mq-boss-ping-flag"; el.style.setProperty("--c", this.mark.color); el.textContent = this.mark.icon; el.setAttribute("aria-hidden", "true"); return el; }
  eq(other: PingGutter) { return other.mark.icon === this.mark.icon && other.mark.color === this.mark.color; }
}
class PingNote extends WidgetType {
  constructor(readonly mark: PingMark) { super(); }
  toDOM() { const el = document.createElement("span"); el.className = "mq-boss-ping-note"; el.style.setProperty("--c", this.mark.color); el.textContent = `${this.mark.icon} ${this.mark.text}`; return el; }
  eq(other: PingNote) { return other.mark.text === this.mark.text && other.mark.color === this.mark.color; }
}
function pingNotes(state: EditorState, marks: PingMark[]): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  for (const m of [...marks].filter((x) => x.line <= state.doc.lines).sort((a, b) => a.line - b.line)) {
    const at = state.doc.line(m.line).to;
    builder.add(at, at, Decoration.widget({ widget: new PingNote(m), side: 1 }));
  }
  return builder.finish();
}
const pingField = StateField.define<PingMark[]>({
  create: () => [],
  update: (value, tr) => { for (const e of tr.effects) if (e.is(setPings)) return e.value; return value; },
  provide: (field) => [
    EditorView.decorations.compute([field, "doc"], (state) => pingNotes(state, state.field(field))),
    gutter({
      class: "mq-boss-ping-gutter",
      markers: (view) => {
        const builder = new RangeSetBuilder<GutterMarker>();
        for (const m of [...view.state.field(field)].filter((x) => x.line <= view.state.doc.lines).sort((a, b) => a.line - b.line)) {
          builder.add(view.state.doc.line(m.line).from, view.state.doc.line(m.line).from, new PingGutter(m));
        }
        return builder.finish();
      }
    })
  ]
});

/** The shared editor. Remounts when the local copy is rebuilt (key it on the room's `generation`). */
export type SharedPerson = { name: string; color: string; you: boolean; ping: { line: number; kind: PingKind } | null };
export function SharedEditor({ fight, people, readOnly, onCursorLine, label = "Shared Python solution editor" }: {
  fight: { doc: Y.Doc; awareness: Awareness };
  /** Who is in the room (for pings pinned to their cursor line). */
  people: SharedPerson[];
  readOnly: boolean;
  onCursorLine: (line: number) => void;
  label?: string;
}) {
  const host = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const cursorRef = useRef(onCursorLine);
  cursorRef.current = onCursorLine;
  const pings = useMemo<PingMark[]>(() => people.filter((f) => f.ping).map((f) => ({
    line: f.ping!.line, icon: PING_KINDS[f.ping!.kind].icon, text: `${f.you ? "You" : f.name}: ${PING_KINDS[f.ping!.kind].label}`, color: f.color
  })), [people]);

  useEffect(() => {
    if (!host.current) return;
    const ytext = fight.doc.getText(DOC_TEXT);
    const state = EditorState.create({
      doc: ytext.toString(),
      extensions: [
        lineNumbers(), history(), drawSelection(), highlightActiveLine(), bracketMatching(),
        indentUnit.of("    "), EditorState.tabSize.of(4), python(), syntaxHighlighting(highlight), theme,
        keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap]),
        EditorView.contentAttributes.of({ "aria-label": label, spellcheck: "false", autocorrect: "off", autocapitalize: "off" }),
        EditorView.editable.of(!readOnly), EditorState.readOnly.of(readOnly),
        pingField,
        EditorView.updateListener.of((u) => { if (u.selectionSet || u.docChanged) cursorRef.current(u.state.doc.lineAt(u.state.selection.main.head).number); }),
        yCollab(ytext, fight.awareness)
      ]
    });
    const view = new EditorView({ state, parent: host.current });
    // Long lines scroll sideways on phones: the scroll area itself must be reachable by keyboard.
    view.scrollDOM.tabIndex = 0;
    viewRef.current = view;
    return () => { view.destroy(); viewRef.current = null; };
    // Remount on a rebuilt copy or a read-only change.
  }, [fight.doc, fight.awareness, readOnly, label]);

  useEffect(() => { viewRef.current?.dispatch({ effects: setPings.of(pings) }); }, [pings]);

  return <div ref={host} className="mq-boss-editor" data-testid="shared-editor" />;
}

/** "connection lost 0:42" etc. */
export function lostFor(ago: number | null) {
  if (ago === null || ago < LOST_AFTER_MS) return null;
  const s = Math.floor(ago / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
