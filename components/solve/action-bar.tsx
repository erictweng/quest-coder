import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { PixelSprite } from "../medieval/sprites";

/** Quest title and the Run / Submit action bar above the editor. Labels stay plain so the action is obvious. */
export function ActionBar({ title, isBoss, disabled, running, readying = false, resetConfirmOpen, onAskReset, onReset, onKeep, onRun, onSubmit }: {
  title: string;
  isBoss: boolean;
  disabled: boolean;
  running: boolean;
  /** Run basic is waiting for Python to finish loading in this browser (first Run of a visit). */
  readying?: boolean;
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
        <p className="sr-only" role="status" data-testid="run-readying">{readying ? "Readying the training dummy. Python is loading in your browser; your run starts as soon as it's ready." : ""}</p>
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
          {readying ? "Readying the training dummy…" : running ? "Running…" : <><PixelSprite name="sword" scale={2} />Run basic</>}
        </button>
        <button type="button" className="mq-btn mq-btn--primary mq-notch !min-h-[40px] !px-4 !py-1 text-sm" disabled={disabled} onClick={onSubmit}>
          <PixelSprite name="banner" scale={2} />{isBoss ? "Submit Boss" : "Submit all"}
        </button>
      </div>
    </div>
  );
}

const LINE_PX = 24;

/**
 * The editor keeps a plain dark, monospace surface; the game frame is only the oak border around it.
 * During a replay, `replayLine` draws a bar behind that line of the textarea (a textarea can't style
 * single lines) and marks it in the gutter, and the editor scrolls to keep it in view.
 */
export function CodeEditor({ gutterRef, textareaRef, lineCount, replayLine, children }: {
  gutterRef: RefObject<HTMLPreElement | null>;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  lineCount: number;
  replayLine?: number;
  children: ReactNode;
}) {
  const barRef = useRef<HTMLDivElement | null>(null);

  // Keep the bar on its line as the textarea scrolls (direct style write: no re-render per scroll event).
  useEffect(() => {
    const area = textareaRef.current;
    const bar = barRef.current;
    if (!area || !bar || !replayLine) return;
    const place = () => { bar.style.transform = `translateY(${(replayLine - 1) * LINE_PX - area.scrollTop}px)`; };
    place();
    area.addEventListener("scroll", place);
    return () => area.removeEventListener("scroll", place);
  }, [replayLine, textareaRef]);

  // Bring the replay line into view when it leaves the visible part of the editor.
  useEffect(() => {
    const area = textareaRef.current;
    if (!area || !replayLine) return;
    const top = (replayLine - 1) * LINE_PX;
    if (top < area.scrollTop || top + LINE_PX > area.scrollTop + area.clientHeight) {
      area.scrollTop = Math.max(0, top - Math.floor(area.clientHeight / 3));
    }
  }, [replayLine, textareaRef]);

  return (
    <div className="mq-editor-frame mq-panel mq-panel--oak mq-notch !p-2">
      <div className="mq-code-surface p-3" data-testid="code-surface">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--mq-textMuted)]">
          <span className="flex items-center gap-2">
            <span className="font-mono">solution.py</span>
            {replayLine ? <span className="mq-replay-chip" data-testid="editor-replay-status">▶ Replay · line {replayLine}</span> : null}
          </span>
          <span>Tab/Shift+Tab indent · <kbd className="mq-kbd">Ctrl/Cmd+Enter</kbd> runs basic cases</span>
        </div>
        <div className="mq-code-grid grid grid-cols-[3rem_minmax(0,1fr)] gap-3">
          <pre ref={gutterRef} aria-hidden="true" className="m-0 select-none overflow-hidden text-right font-mono text-sm leading-6 text-[#9A948A]">
            {Array.from({ length: lineCount }, (_, index) => (
              <span key={index} className={replayLine === index + 1 ? "mq-gutter-active" : undefined}>{replayLine === index + 1 ? "▶" : ""}{index + 1}{"\n"}</span>
            ))}
          </pre>
          <div className="mq-editor-well relative min-w-0 overflow-hidden">
            {replayLine ? <div ref={barRef} aria-hidden="true" className="mq-replay-bar" data-testid="editor-replay-line" data-line={replayLine} /> : null}
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
