"use client";

import { useEffect } from "react";
import { playLabel, type StepAction, type StepState } from "../../lib/playground/steps";

/**
 * Step 3 of every playground: Back / Play-Pause / Next / Reset over the definition-level frames,
 * with a frame counter. The caption is rendered by the parent (it knows what each frame means).
 */
export function StepControls({ state, total, dispatch, label }: { state: StepState; total: number; dispatch: (action: StepAction) => void; label: string }) {
  const play = playLabel(state, total);
  const icon = play === "Pause" ? "❚❚" : play === "Replay" ? "↻" : "▶";
  return (
    <div className="mq-pg-stepper" role="group" aria-label={label}>
      <button type="button" className="mq-pg-btn mq-pg-btn--sm" disabled={state.step <= 0} onClick={() => dispatch({ type: "step-back" })}>
        <span aria-hidden="true">◀ </span>Back
      </button>
      <button type="button" className="mq-pg-btn mq-pg-btn--gold mq-pg-btn--sm" onClick={() => dispatch({ type: "step-play" })} data-testid="pg-play">
        <span aria-hidden="true">{icon} </span>
        {play}
      </button>
      <button type="button" className="mq-pg-btn mq-pg-btn--sm" disabled={state.step >= total - 1} onClick={() => dispatch({ type: "step-next" })}>
        Next<span aria-hidden="true"> ▶</span>
      </button>
      <button type="button" className="mq-pg-btn mq-pg-btn--ghost mq-pg-btn--sm" disabled={state.step < 0} onClick={() => dispatch({ type: "step-reset" })}>
        Reset
      </button>
      <span className="mq-pg-ctr" data-testid="pg-step">
        {state.step < 0 ? "not started" : `step ${state.step + 1} / ${total}`}
      </span>
    </div>
  );
}

/** Advances a playing step player one frame every `ms`. Elapsed time is the timer's, not a state updater's. */
export function useStepTimer(state: StepState, ms: number, dispatch: (action: StepAction) => void) {
  const { playing, step } = state;
  useEffect(() => {
    if (!playing) return;
    const id = window.setTimeout(() => dispatch({ type: "step-tick" }), ms);
    return () => window.clearTimeout(id);
  }, [playing, step, ms, dispatch]);
}
