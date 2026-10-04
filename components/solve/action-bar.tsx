import type { ReactNode, RefObject } from "react";
import { PixelSprite } from "../medieval/sprites";

/** Quest title and the Run / Submit action bar above the editor. Labels stay plain so the action is obvious. */
export function ActionBar({ title, isBoss, disabled, running, resetConfirmOpen, onAskReset, onReset, onKeep, onRun, onSubmit }: {
  title: string;
  isBoss: boolean;
  disabled: boolean;
  running: boolean;
  resetConfirmOpen: boolean;
  onAskReset: () => void;
  onReset: () => void;
  onKeep: () => void;
  onRun: () => void;
  onSubmit: () => void;
}) {
  return (
    <div className="mq-panel mq-panel--stone mq-notch flex flex-wrap items-center justify-between gap-3 !px-3 !py-2">
      <div className="min-w-0">
        <h2 className="truncate text-lg font-bold">{title}</h2>
        <p className="m-0 hidden text-xs text-[var(--mq-textMuted)] sm:block">Run basic checks the examples. {isBoss ? "Submit Boss" : "Submit all"} runs every test and clears the quest.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Quest actions">
        {resetConfirmOpen ? (
          <>
            <span className="text-xs text-[var(--mq-ember)]">Replace your code with the starter code?</span>
            <button type="button" className="mq-btn mq-btn--wood mq-notch !min-h-[40px] !px-3 !py-1 text-sm" onClick={onReset}>Reset code</button>
            <button type="button" className="mq-btn mq-btn--secondary mq-notch !min-h-[40px] !px-3 !py-1 text-sm" onClick={onKeep}>Keep my code</button>
          </>
        ) : (
          <button type="button" className="mq-btn mq-btn--wood mq-notch !min-h-[40px] !px-3 !py-1 text-sm" onClick={onAskReset}>Reset</button>
        )}
        <button type="button" className="mq-btn mq-btn--secondary mq-notch !min-h-[40px] !px-4 !py-1 text-sm" disabled={disabled} onClick={onRun}>
          {running ? "Running…" : <><PixelSprite name="sword" scale={2} />Run basic</>}
        </button>
        <button type="button" className="mq-btn mq-btn--primary mq-notch !min-h-[40px] !px-4 !py-1 text-sm" disabled={disabled} onClick={onSubmit}>
          <PixelSprite name="banner" scale={2} />{isBoss ? "Submit Boss" : "Submit all"}
        </button>
      </div>
    </div>
  );
}

/** The editor keeps a plain dark, monospace surface; the game frame is only the oak border around it. */
export function CodeEditor({ gutterRef, gutter, children }: { gutterRef: RefObject<HTMLPreElement | null>; gutter: string; children: ReactNode }) {
  return (
    <div className="mq-editor-frame mq-panel mq-panel--oak mq-notch !p-2">
      <div className="mq-code-surface p-3" data-testid="code-surface">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--mq-textMuted)]">
          <span className="font-mono">solution.py</span>
          <span>Tab/Shift+Tab indent · <kbd className="mq-kbd">Ctrl/Cmd+Enter</kbd> runs basic cases</span>
        </div>
        <div className="mq-code-grid grid grid-cols-[3rem_minmax(0,1fr)] gap-3">
          <pre ref={gutterRef} aria-hidden="true" className="m-0 select-none overflow-hidden text-right font-mono text-sm leading-6 text-[#9A948A]">{gutter}</pre>
          {children}
        </div>
      </div>
    </div>
  );
}
