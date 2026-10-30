"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from "react";
import { clampNotebookRect, keyNudge, layoutToRect, rectToLayout, type Rect } from "../../lib/notebook-layout";
import { MAX_NOTE_CHARS, type NotebookLayout } from "../../lib/progress";
import { leatherTile } from "../medieval/leather";
import { PixelSprite } from "../medieval/sprites";

export type JournalPathNode = { id: string; label: string; state: "current" | "cleared" | "open" | "locked"; isBoss: boolean; lockedReason?: string };

function useViewport() {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const read = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);
  return size;
}

/**
 * The Quest Notebook: an oak-bound pocket notebook.
 * Desktop: floats over the page; drag it by the leather binding, resize it from the dog-ear, and keep
 * coding while it's open. Phones (`docked`): full screen and modal; close it to get back to the editor.
 */
export function QuestJournal({ dialogRef, onKeyDown, title, subtitle, onClose, path = [], onSelect = () => undefined, tabs, activeTab, tabRefs, onTab, children, footer, docked, layout, onLayoutCommit, idPrefix = "quest-notebook", label = "Quest Notebook", testId = "quest-notebook", lockedTabs, wide = false }: {
  dialogRef: RefObject<HTMLElement | null>;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  title: string;
  subtitle: string;
  onClose: () => void;
  /** The mini quest path; omitted for other books (e.g. Friends). */
  path?: JournalPathNode[];
  onSelect?: (id: string) => void;
  tabs: readonly string[];
  activeTab: string;
  tabRefs: RefObject<Array<HTMLButtonElement | null>>;
  onTab: (tab: string) => void;
  children: ReactNode;
  /** Small settings line under the page content (e.g. the Q shortcut switch). */
  footer?: ReactNode;
  docked: boolean;
  layout?: NotebookLayout;
  onLayoutCommit: (layout: NotebookLayout) => void;
  /** Same book, different contents: ids, cover label and test id (defaults: the Quest Notebook). */
  idPrefix?: string;
  label?: string;
  testId?: string;
  /** Tabs that can't be opened right now, with the reason (shown in the tab's panel and as its title). */
  lockedTabs?: Partial<Record<string, string>>;
  /** No saved layout yet: open wide enough for a two-page spread (quests with a playground). */
  wide?: boolean;
}) {
  const noun = idPrefix === "quest-notebook" ? "notebook" : label.toLowerCase();
  const viewport = useViewport();
  const [rect, setRect] = useState<Rect | null>(null);
  const drag = useRef<{ mode: "move" | "resize"; startX: number; startY: number; start: Rect } | null>(null);
  const layoutKey = layout ? `${layout.x},${layout.y},${layout.w},${layout.h}` : wide ? "default-wide" : "default";

  // Follow the saved layout and the window size, except mid-drag.
  useLayoutEffect(() => {
    if (!viewport || drag.current) return;
    setRect(layoutToRect(layout, viewport.w, viewport.h, wide));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutKey, viewport?.w, viewport?.h]);

  const commit = (next: Rect) => { if (viewport) onLayoutCommit(rectToLayout(next, viewport.w, viewport.h)); };

  function onPointerDown(event: ReactPointerEvent<HTMLElement>, mode: "move" | "resize") {
    if (docked || !rect || event.button !== 0) return;
    if (mode === "move" && (event.target as HTMLElement).closest("button:not([data-grip])")) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { mode, startX: event.clientX, startY: event.clientY, start: rect };
  }
  function onPointerMove(event: ReactPointerEvent<HTMLElement>) {
    const active = drag.current;
    if (!active || !viewport) return;
    const dx = event.clientX - active.startX;
    const dy = event.clientY - active.startY;
    const next = active.mode === "move" ? { ...active.start, x: active.start.x + dx, y: active.start.y + dy } : { ...active.start, w: active.start.w + dx, h: active.start.h + dy };
    setRect(clampNotebookRect(next, viewport.w, viewport.h));
  }
  function onPointerUp() {
    if (!drag.current) return;
    drag.current = null;
    if (rect) commit(rect);
  }
  function onGripKey(event: KeyboardEvent<HTMLElement>, mode: "move" | "resize") {
    if (!rect || !viewport) return;
    const nudged = keyNudge(rect, event.key, event.shiftKey, mode);
    if (!nudged) return;
    event.preventDefault();
    event.stopPropagation();
    const next = clampNotebookRect(nudged, viewport.w, viewport.h);
    setRect(next);
    commit(next);
  }

  // Keep the page from scrolling behind the full-screen phone notebook.
  useEffect(() => {
    if (!docked) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [docked]);

  // Tall journals carry index tabs down the right edge; short ones (and phones) put them in a row on the page.
  const sideTabs = !docked && (rect?.h ?? 0) >= SIDE_TABS_MIN_HEIGHT;
  const leather = useLeather();
  const style = docked || !rect ? undefined : { left: rect.x, top: rect.y, width: rect.w, height: rect.h };
  const tabList = (
    <div className={sideTabs ? "mq-journal-tabs mq-journal-tabs--side" : "mq-journal-tabs mq-journal-tabs--row"} role="tablist" aria-label={`${label} tabs`} data-layout={sideTabs ? "side" : "row"}>
      {tabs.map((tab, index) => (
        <button
          type="button"
          ref={(element) => { tabRefs.current[index] = element; }}
          key={tab}
          id={`${idPrefix}-tab-${tab.toLowerCase().replace(/\s+/g, "-")}`}
          role="tab"
          aria-selected={activeTab === tab}
          aria-controls={`${idPrefix}-panel-${tab.toLowerCase().replace(/\s+/g, "-")}`}
          tabIndex={activeTab === tab ? 0 : -1}
          className="mq-journal-tab"
          aria-disabled={lockedTabs?.[tab] ? true : undefined}
          title={lockedTabs?.[tab]}
          onClick={() => onTab(tab)}
        >{tab}{lockedTabs?.[tab] ? <span aria-hidden="true"> 🔒</span> : null}{lockedTabs?.[tab] ? <span className="sr-only">, locked</span> : null}</button>
      ))}
    </div>
  );
  return (
    <aside
      ref={dialogRef}
      id={`${idPrefix}-dialog`}
      role="dialog"
      aria-modal={docked ? "true" : "false"}
      aria-labelledby={`${idPrefix}-title`}
      aria-describedby={`${idPrefix}-description`}
      onKeyDown={onKeyDown}
      data-testid={testId}
      data-docked={docked || undefined}
      data-tabs={sideTabs ? "side" : "row"}
      className="quest-notebook-panel mq-notebook"
      style={{ ...style, visibility: !docked && !rect ? "hidden" : undefined, ["--leather" as string]: leather ? `url(${leather})` : undefined }}
    >
      <span className="mq-notebook__cover" aria-hidden="true" />
      <span className="mq-notebook__spine" aria-hidden="true" />
      <span className="mq-notebook__elastic" aria-hidden="true" />
      <span className="mq-notebook__ribbon" aria-hidden="true" />

      <div
        className="mq-notebook__binding"
        data-testid="notebook-binding"
        onPointerDown={(event) => onPointerDown(event, "move")}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {docked ? null : (
          <button type="button" data-grip className="mq-notebook__grip" aria-label={`Move ${noun} (arrow keys; Shift for bigger steps)`} onKeyDown={(event) => onGripKey(event, "move")}>
            <span aria-hidden="true">⠿</span>
          </button>
        )}
        <div className="min-w-0 flex-1">
          <p className="mq-notebook__label">{label}</p>
          <h2 id={`${idPrefix}-title`} className="mq-notebook__title">{title}</h2>
        </div>
        <button type="button" className="mq-notebook__clasp" aria-label="Close" title={`Close ${noun}`} onClick={onClose}><span aria-hidden="true">✕</span></button>
      </div>

      <div className="mq-notebook__pages">
        <div className="mq-notebook__body">
          {sideTabs ? null : tabList}
          <p id={`${idPrefix}-description`} className="m-0 mb-2 text-sm text-[var(--mq-inkMuted)]">{subtitle}</p>
          {path.length ? <div className="mb-3" aria-label="Mini quest path" role="group">
            <div className="flex flex-wrap items-center gap-2">
              {path.map((node, index) => (
                <span key={node.id} className="flex items-center gap-2">
                  {index > 0 ? <span aria-hidden="true" className="text-[var(--mq-inkMuted)]">›</span> : null}
                  <button
                    type="button"
                    className={`mq-btn mq-notch !min-h-[36px] !gap-2 !px-3 !py-1 text-sm ${node.state === "current" ? "mq-btn--primary" : "mq-btn--secondary"}`}
                    onClick={() => { if (node.state !== "locked") onSelect(node.id); }}
                    disabled={node.state === "locked"}
                    aria-disabled={node.state === "locked"}
                    aria-current={node.state === "current" ? "step" : undefined}
                    title={node.state === "locked" ? node.lockedReason : undefined}
                  >
                    <PixelSprite name={node.state === "locked" ? "lock" : node.state === "cleared" ? "check" : node.isBoss ? "castle" : "scroll"} scale={2} />
                    {node.label}
                  </button>
                </span>
              ))}
            </div>
          </div> : null}
          <div id={`${idPrefix}-panel-${activeTab.toLowerCase().replace(/\s+/g, "-")}`} role="tabpanel" aria-labelledby={`${idPrefix}-tab-${activeTab.toLowerCase().replace(/\s+/g, "-")}`} tabIndex={0} className="mq-notebook__panel">
            {children}
          </div>
          {footer ? <div className="mq-notebook__footer">{footer}</div> : null}
        </div>
        {docked ? null : (
          <button
            type="button"
            className="mq-notebook__dogear"
            data-testid="notebook-resize"
            aria-label={`Resize ${noun} (arrow keys; Shift for bigger steps)`}
            onPointerDown={(event) => onPointerDown(event, "resize")}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onKeyDown={(event) => onGripKey(event, "resize")}
          />
        )}
      </div>
      {sideTabs ? tabList : null}
    </aside>
  );
}

const SIDE_TABS_MIN_HEIGHT = 520;

/** Leather grain is drawn on a canvas, so it only exists in the browser. */
function useLeather() {
  const [url, setUrl] = useState("");
  useEffect(() => { setUrl(leatherTile("mid")); }, []);
  return url;
}

export type NotesStatus = "idle" | "saving" | "saved" | "retry" | "local";

/** The player's own notes for this quest, on a lined page. */
export function NotesPanel({ value, onChange, status, questTitle }: { value: string; onChange: (value: string) => void; status: NotesStatus; questTitle: string }) {
  const count = [...value].length;
  const label = status === "saving" ? "Saving…" : status === "saved" ? "Saved to your account" : status === "retry" ? "Not saved yet, will retry" : status === "local" ? "Saved in this browser only. Sign in to keep notes on every device." : "";
  return (
    <div className="text-[var(--mq-ink)]">
      <label htmlFor="quest-notes" className="block text-base font-bold">Notes for {questTitle}</label>
      <p className="mq-reading m-0 mb-2 text-sm text-[var(--mq-inkMuted)]">Your own scratch page. It never affects grading or rewards.</p>
      <textarea
        id="quest-notes"
        className="mq-notes"
        value={value}
        maxLength={MAX_NOTE_CHARS}
        onChange={(event) => onChange(event.target.value)}
        placeholder="e.g. base case first: ways(0) = ways(1) = 1"
        spellCheck
      />
      <div className="mt-1 flex flex-wrap justify-between gap-2 text-sm">
        <span role="status" aria-live="polite" data-testid="notes-status" className={status === "retry" ? "text-[var(--mq-inkRuby)]" : "text-[var(--mq-inkMuted)]"}>{label}</span>
        {count > MAX_NOTE_CHARS - 500 ? <span className="text-[var(--mq-inkMuted)]">{count} / {MAX_NOTE_CHARS}</span> : null}
      </div>
    </div>
  );
}

/** Dark tray inside a parchment page for technical content (replays, logs) that is styled for stone. */
export function StoneTray({ children }: { children: ReactNode }) {
  return <div className="mq-panel mq-panel--stone !p-3 text-[var(--mq-text)]">{children}</div>;
}
