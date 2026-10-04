import type { ReactNode } from "react";
import { PixelSprite } from "../medieval/sprites";

/** Results panel: status line, guidance, and either the per-case log or the step-through replay. */
export function CombatLog({ statusLabel, statusGood, replayLabel, attemptsCount, onOpenSubmissions, headerAction, notices, children, className = "" }: {
  statusLabel: string;
  statusGood: boolean;
  replayLabel: string | null;
  attemptsCount: number;
  onOpenSubmissions: () => void;
  headerAction?: ReactNode;
  notices: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`mq-combat-log mq-panel mq-panel--stone mq-notch !p-3 ${className}`} aria-labelledby="combat-log-title" data-testid="combat-log">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 id="combat-log-title" className="flex items-center gap-2 text-lg font-bold"><PixelSprite name="sword" scale={2} />Combat log</h3>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="mq-hud-chip"><PixelSprite name={statusGood ? "check" : "scroll"} scale={2} />{statusLabel}</span>
          {replayLabel ? <span className="mq-hud-chip">{replayLabel}</span> : null}
          {headerAction}
          <button type="button" className="mq-btn mq-btn--secondary mq-notch !min-h-[36px] !px-3 !py-1 text-xs" onClick={onOpenSubmissions}>Submissions ({attemptsCount})</button>
        </div>
      </div>
      {notices}
      {children}
    </section>
  );
}
