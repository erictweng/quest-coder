import type { RunResult } from "./game-types.ts";
import { submitAnimates } from "./submit-moment.ts";

/** Watching/empty timelines suppress playback, never the authoritative result's ending. */
export function partyResultPresentation(run: (RunResult & { source?: string }) | null, watched: boolean, replayAvailable: boolean) {
  if (!run) return { graded: null, source: undefined, animate: false };
  const { source, ...result } = run;
  const graded = result as RunResult;
  return { graded, source, animate: !watched && replayAvailable && submitAnimates(graded) };
}
