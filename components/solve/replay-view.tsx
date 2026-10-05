import type { ReplayCase, TimelineEvent } from "../../lib/game-types";
import { CodeTrace, OutcomeBadge, PlaybackControls, SceneRenderer, VarsPanel } from "../replay/scenes";

export type ReplayPlayback = {
  cursor: number;
  total: number;
  playing: boolean;
  speed: number;
  onBack: () => void;
  onStep: () => void;
  onSkipStart: () => void;
  onSkipEnd: () => void;
  onToggle: () => void;
  onSpeed: () => void;
};

/** Step-through replay of one test case. `stacked` lays it out for a narrow column such as the combat log. */
export function ReplayView({ replay, stale, caseLabel, playback, activeReadIndex, vars, mode, ranSource, activeLine, activeEvent, stacked = false, showTrace = true, stairs = false, events }: {
  replay: ReplayCase;
  stale: boolean;
  caseLabel: string;
  playback: ReplayPlayback;
  activeReadIndex?: number;
  vars: Record<string, unknown>;
  mode: string;
  ranSource: string;
  activeLine?: number;
  activeEvent?: TimelineEvent;
  stacked?: boolean;
  /** Off when the editor itself highlights the current line. */
  showTrace?: boolean;
  /** Draw the castle staircase (Climbing Stairs packs). */
  stairs?: boolean;
  events?: TimelineEvent[];
}) {
  return (
    <div className="space-y-4" data-testid="replay-view">
      {stale ? <p className="mq-notice-line mq-notice-line--amethyst">Replay from the previous run; it does not describe the current editor source.</p> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <OutcomeBadge status={replay.status} passed={replay.passed} />
        <p className="mq-hud-chip m-0 text-xs">Replay case: {caseLabel}</p>
        <PlaybackControls {...playback} />
      </div>
      <SceneRenderer replay={replay} activeReadIndex={activeReadIndex} vars={vars} mode={mode} stairs={stairs} events={events} cursor={playback.cursor} />
      {showTrace ? (
        <div className={stacked ? "grid gap-4" : "grid gap-4 lg:grid-cols-2"}>
          <CodeTrace code={ranSource} activeLine={activeLine} />
          <VarsPanel vars={vars} event={activeEvent} />
        </div>
      ) : <VarsPanel vars={vars} event={activeEvent} />}
    </div>
  );
}
