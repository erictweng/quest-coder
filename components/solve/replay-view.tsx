import type { KeyboardEvent } from "react";
import type { ReplayCase, TimelineEvent } from "../../lib/game-types";
import { isTypingTarget } from "../../lib/shortcuts";
import type { StairsFrame } from "../../lib/stairs-beats";
import type { ScrollFrame } from "../../lib/joust-scroll";
import { CodeTrace, OutcomeBadge, PlaybackControls, SceneRenderer, VarsPanel } from "../replay/scenes";
import { JoustScroll } from "../replay/joust-scroll";
import type { DanceScene } from "../../lib/wobble-dance";
import { WobbleDance } from "../replay/wobble-dance";
import { queueMode, queueOf, type QueueFrame } from "../../lib/dragon-queue";
import { DragonQueue } from "../replay/dragon-queue";
import type { CauldronFrame, CauldronKind } from "../../lib/goblin-cauldron";
import { GoblinCauldron } from "../replay/goblin-cauldron";
import { masqCaseOf, type MasqFrame } from "../../lib/masquerade-line";
import { MasqueradeLine } from "../replay/masquerade-line";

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
  speeds: number[];
  onSpeedSet: (speed: number) => void;
};

/** Step-through replay of one test case. `stacked` lays it out for a narrow column such as the combat log. */
export function ReplayView({ replay, stale, caseLabel, playback, activeReadIndex, vars, mode, ranSource, activeLine, activeEvent, stacked = false, showTrace = true, stairs = false, vault = false, thorns = false, events, stairsFrames, scrollFrames, danceScene, queueFrames, cauldron, masqFrames }: {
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
  /** Draw the Spun Vault row of chests (binary-search packs). */
  vault?: boolean;
  /** Forest · Mallow's thorn steps with the player's own chalk marks (LC 746). */
  thorns?: boolean;
  events?: TimelineEvent[];
  /** Beat plan for the staircase: the playback cursor walks frames, each pointing at a timeline event. */
  stairsFrames?: StairsFrame[];
  /** Tutorial Island · the Royal Joust: Herald Pip's scroll, one frame per call. */
  scrollFrames?: ScrollFrame[];
  /** Tutorial Island · Sir Wobblesworth: the Dance Card over his village grid, one frame per step. */
  danceScene?: DanceScene;
  /** Tutorial Island · the Picky Dragon: Marigold's Queue, one frame per pouch and one compare per chest. */
  queueFrames?: QueueFrame[];
  /** Tutorial Island · the Numerology Goblin: Grizzle's Cauldron, one frame per digit / pour. */
  cauldron?: { kind: CauldronKind; frames: CauldronFrame[] };
  /** Tutorial Island · the Masquerade Ball: the line of guests and the tally book, one frame per guest. */
  masqFrames?: MasqFrame[];
}) {
  const frame = stairsFrames?.[Math.min(playback.cursor, stairsFrames.length - 1)] ?? scrollFrames?.[Math.min(playback.cursor, scrollFrames.length - 1)] ?? queueFrames?.[Math.min(playback.cursor, queueFrames.length - 1)] ?? masqFrames?.[Math.min(playback.cursor, masqFrames.length - 1)];
  const masqFrame = masqFrames?.[Math.min(playback.cursor, masqFrames.length - 1)];
  const masq = masqFrames ? masqCaseOf(replay) : null;
  const scrollFrame = scrollFrames?.[Math.min(playback.cursor, scrollFrames.length - 1)];
  const danceFrame = danceScene?.frames[Math.min(playback.cursor, danceScene.frames.length - 1)];
  const args = (replay.arguments ?? {}) as Record<string, unknown>;
  const queueFrame = queueFrames?.[Math.min(playback.cursor, queueFrames.length - 1)];
  const queue = queueFrames ? queueOf(args) : null;
  const scrollCalls = Array.isArray(args.operations) ? args.operations.map(String) : Array.isArray(args.shouts) ? args.shouts.map(String) : null;
  const sceneCursor = frame ? frame.event : playback.cursor;
  // ← / → step one beat and Space plays or pauses, but only inside the replay and never while typing.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target as HTMLElement)) return;
    if (event.key === "ArrowLeft") { event.preventDefault(); playback.onBack(); }
    else if (event.key === "ArrowRight") { event.preventDefault(); playback.onStep(); }
    else if (event.key === " " && !(event.target as HTMLElement).closest("button")) { event.preventDefault(); playback.onToggle(); }
  };
  return (
    <div className="space-y-4" data-testid="replay-view" onKeyDown={onKeyDown}>
      {stale ? <p className="mq-notice-line mq-notice-line--amethyst">Replay from the previous run; it does not describe the current editor source.</p> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <OutcomeBadge status={replay.status} passed={replay.passed} />
        <p className="mq-hud-chip m-0 text-xs">Replay case: {caseLabel}</p>
        <PlaybackControls {...playback} />
      </div>
      <div tabIndex={0} className="mq-replay-focus" aria-label="Replay scene. Space plays or pauses; left and right arrows step.">
        {masqFrames && masqFrame && masq ? (
          <MasqueradeLine kase={masq} frame={masqFrame} step={{ index: Math.min(playback.cursor, masqFrames.length - 1), count: masqFrames.length }} />
        ) : cauldron && cauldron.frames.length ? (
          <GoblinCauldron kind={cauldron.kind} frame={cauldron.frames[Math.min(playback.cursor, cauldron.frames.length - 1)]} step={{ index: Math.min(playback.cursor, cauldron.frames.length - 1), count: cauldron.frames.length }} />
        ) : danceScene && danceFrame ? (
          <WobbleDance mode={danceScene.mode} card={danceScene.card} letter={danceScene.letter} frame={danceFrame} step={{ index: Math.min(playback.cursor, danceScene.frames.length - 1), count: danceScene.frames.length }} />
        ) : queueFrames && queueFrame && queue ? (
          <DragonQueue mode={queueMode(replay) ?? queue.mode} rows={queue.rows} given={queue.given} frame={queueFrame} step={{ index: Math.min(playback.cursor, queueFrames.length - 1), count: queueFrames.length }} />
        ) : scrollFrames && scrollFrame ? (
          <JoustScroll calls={scrollCalls} frame={scrollFrame} step={{ index: Math.min(playback.cursor, scrollFrames.length - 1), count: scrollFrames.length }} />
        ) : (
          <SceneRenderer replay={replay} activeReadIndex={activeReadIndex} vars={vars} mode={mode} stairs={stairs} vault={vault} thorns={thorns} events={events} cursor={sceneCursor} frames={stairsFrames} frameIndex={stairsFrames ? playback.cursor : undefined} source={ranSource} />
        )}
      </div>
      {scrollFrames || danceScene || queueFrames || cauldron || masqFrames ? null : showTrace ? (
        <div className={stacked ? "grid gap-4" : "grid gap-4 lg:grid-cols-2"}>
          <CodeTrace code={ranSource} activeLine={activeLine} />
          <VarsPanel vars={vars} event={activeEvent} />
        </div>
      ) : <VarsPanel vars={vars} event={activeEvent} />}
    </div>
  );
}
