/**
 * Shared "Watch it" step player for the problem playgrounds (pure, no React).
 *
 * step = -1 means "not started" (the caption invites the player to press Play). Frames are
 * 0..total-1; the last frame is always the final result. Playing advances one frame per tick and
 * stops on the last frame. Any edit to the input resets the player (see `STEP_IDLE`).
 */
export type StepState = { step: number; playing: boolean };

export type StepAction =
  | { type: "step-play" }
  | { type: "step-pause" }
  | { type: "step-tick" }
  | { type: "step-next" }
  | { type: "step-back" }
  | { type: "step-reset" };

export const STEP_IDLE: StepState = { step: -1, playing: false };

export function isStepAction(action: { type: string }): action is StepAction {
  return action.type.startsWith("step-");
}

export function stepReduce(state: StepState, action: StepAction, total: number): StepState {
  const last = Math.max(0, total - 1);
  switch (action.type) {
    case "step-play": {
      if (state.playing) return { ...state, playing: false };
      // Play from the start when finished (or not started); otherwise resume. The first frame shows at once.
      const from = state.step >= last ? -1 : state.step;
      const step = Math.min(last, from + 1);
      return { step, playing: step < last };
    }
    case "step-pause":
      return state.playing ? { ...state, playing: false } : state;
    case "step-tick": {
      if (!state.playing) return state;
      const step = Math.min(last, state.step + 1);
      return { step, playing: step < last };
    }
    case "step-next":
      return { step: Math.min(last, state.step + 1), playing: false };
    case "step-back":
      return { step: Math.max(0, state.step - 1), playing: false };
    case "step-reset":
      return STEP_IDLE;
  }
}

/** Label for the Play button: what pressing it will do. */
export function playLabel(state: StepState, total: number): "Pause" | "Play" | "Resume" | "Replay" {
  if (state.playing) return "Pause";
  if (state.step < 0) return "Play";
  return state.step >= total - 1 ? "Replay" : "Resume";
}
