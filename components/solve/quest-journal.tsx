import type { KeyboardEvent, ReactNode, RefObject } from "react";
import { PixelSprite } from "../medieval/sprites";

export type JournalPathNode = { id: string; label: string; state: "current" | "cleared" | "open" | "locked"; isBoss: boolean; lockedReason?: string };

/** The quest notebook as an oak-bound journal: path across the top, ribbon tabs, parchment pages. */
export function QuestJournal({ dialogRef, onKeyDown, title, subtitle, onClose, path, onSelect, tabs, activeTab, tabRefs, onTab, children }: {
  dialogRef: RefObject<HTMLElement | null>;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  title: string;
  subtitle: string;
  onClose: () => void;
  path: JournalPathNode[];
  onSelect: (id: string) => void;
  tabs: readonly string[];
  activeTab: string;
  tabRefs: RefObject<Array<HTMLButtonElement | null>>;
  onTab: (tab: string) => void;
  children: ReactNode;
}) {
  return (
    <aside ref={dialogRef} id="quest-notebook-dialog" role="dialog" aria-modal="true" aria-labelledby="quest-notebook-title" aria-describedby="quest-notebook-description" onKeyDown={onKeyDown} className="quest-notebook-panel mq-journal mq-panel mq-panel--oak fixed bottom-24 right-3 z-50 max-h-[80vh] w-[min(46rem,calc(100vw-1.5rem))] overflow-auto !p-3 sm:right-5">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="m-0 flex items-center gap-2 text-xs uppercase tracking-[0.25em] text-[var(--mq-gold)]"><PixelSprite name="scroll" scale={2} />Quest Notebook</p>
          <h2 id="quest-notebook-title" className="mt-1 text-xl font-bold text-[var(--mq-text)]">{title}</h2>
          <p id="quest-notebook-description" className="m-0 text-sm text-[var(--mq-textMuted)]">{subtitle}</p>
        </div>
        <button type="button" className="mq-btn mq-btn--secondary mq-notch !min-h-[40px] !px-3 !py-1 text-sm" onClick={onClose}>Close</button>
      </div>

      <div className="mb-3" aria-label="Mini quest path" role="group">
        <p className="m-0 mb-2 text-xs uppercase tracking-[0.2em] text-[var(--mq-textMuted)]">Quest path · one quest at a time</p>
        <div className="flex flex-wrap items-center gap-2">
          {path.map((node, index) => (
            <span key={node.id} className="flex items-center gap-2">
              {index > 0 ? <span aria-hidden="true" className="text-[var(--mq-textMuted)]">›</span> : null}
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
      </div>

      <div className="mq-tabs" role="tablist" aria-label="Quest notebook tabs">
        {tabs.map((tab, index) => (
          <button
            type="button"
            ref={(element) => { tabRefs.current[index] = element; }}
            key={tab}
            id={`quest-notebook-tab-${tab.toLowerCase()}`}
            role="tab"
            aria-selected={activeTab === tab}
            aria-controls={`quest-notebook-panel-${tab.toLowerCase()}`}
            tabIndex={activeTab === tab ? 0 : -1}
            className="mq-tab mq-notch"
            onClick={() => onTab(tab)}
          >{tab}</button>
        ))}
      </div>
      <div id={`quest-notebook-panel-${activeTab.toLowerCase()}`} role="tabpanel" aria-labelledby={`quest-notebook-tab-${activeTab.toLowerCase()}`} tabIndex={0} className="mq-panel mq-panel--parchment !mt-0 !p-4">
        {children}
      </div>
    </aside>
  );
}

/** Dark tray inside a parchment page for technical content (replays, logs) that is styled for stone. */
export function StoneTray({ children }: { children: ReactNode }) {
  return <div className="mq-panel mq-panel--stone !p-3 text-[var(--mq-text)]">{children}</div>;
}
