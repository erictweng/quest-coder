"use client";

import type { ReactNode } from "react";

/**
 * Step 2 of every playground: the answer sits under a lift-the-flap card. The player predicts first,
 * then lifts it ("Check my answer" or "Just show me"). Editing the input lowers the flap again
 * (the parent resets `revealed`). While covered the answer is inert, so screen readers can't peek.
 */
export function PredictFlap({ revealed, onReveal, children }: { revealed: boolean; onReveal: () => void; children: ReactNode }) {
  return (
    <div className="mq-pg-flapw">
      <div className="mq-pg-answer" aria-hidden={!revealed} inert={!revealed} data-testid="pg-answer">
        {children}
      </div>
      <div className={`mq-pg-flap${revealed ? " is-lifted" : ""}`} aria-hidden={revealed} inert={revealed} data-testid="pg-flap">
        <span className="mq-pg-flap__note">Answer hidden: predict first</span>
        <button type="button" className="mq-pg-btn mq-pg-btn--gold mq-pg-btn--sm" onClick={onReveal}>
          Check my answer
        </button>
        <button type="button" className="mq-pg-btn mq-pg-btn--ghost mq-pg-btn--sm" onClick={onReveal}>
          Just show me
        </button>
      </div>
    </div>
  );
}

/** ✓ / ✗ line under the revealed answer: words and an icon, never colour alone. */
export function Verdict({ good, wrongText = "Not this one." }: { good: boolean | null; wrongText?: string }) {
  if (good === null) return null;
  return good ? (
    <span className="mq-pg-verdict is-good">
      <span aria-hidden="true">✓ </span>You got it.
    </span>
  ) : (
    <span className="mq-pg-verdict is-bad">
      <span aria-hidden="true">✗ </span>
      {wrongText}
    </span>
  );
}
