import { formatCaseArguments, formatValue } from "../../lib/format";
import type { ReplayCase, Status, TimelineEvent } from "../../lib/game-types";
import type { StairsFrame } from "../../lib/stairs-beats";
import { StairsScene } from "./stairs-scene";
import { VaultRow } from "./vault-row";
import { vaultStateAt } from "../../lib/vault-row";
import { trackedOnly } from "../../lib/replay-names";
import { thornStateAt } from "../../lib/thorn-replay";
import { ThornSteps } from "./thorn-steps";

const OUTCOME_COPY: Record<Status, { title: string; visual: string; tone: string }> = {
  passed: { title: "passed:", visual: "gold relic glow", tone: "text-emerald-200 bg-emerald-500/15 border-emerald-300/40" },
  wrong_answer: { title: "wrong_answer:", visual: "red wrong room, green expected", tone: "text-ruby-200 bg-ruby-500/15 border-ruby-300/40" },
  compile_error: { title: "compile_error:", visual: "broken spell scroll", tone: "text-ember-200 bg-ember-500/15 border-ember-300/40" },
  runtime_error: { title: "runtime_error:", visual: "spark burst", tone: "text-ember-200 bg-ember-500/15 border-ember-300/40" },
  over_budget: { title: "over_budget:", visual: "empty chrono meter", tone: "text-amethyst-200 bg-amethyst-500/15 border-amethyst-300/40" },
  loop_guard: { title: "loop_guard:", visual: "spinning pathfinder", tone: "text-sapphire-200 bg-sapphire-500/15 border-sapphire-300/40" },
  off_end_read: { title: "off_end_read:", visual: "ghost room fall", tone: "text-amethyst-200 bg-amethyst-500/15 border-amethyst-300/40" },
  repeated_work: { title: "repeated_work:", visual: "the same step asked again and again", tone: "text-amethyst-200 bg-amethyst-500/15 border-amethyst-300/40" },
  internal_error: { title: "internal_error:", visual: "theater lights out", tone: "text-stone-200 bg-stone-500/15 border-stone-300/40" }
};

export function OutcomeBadge({ status, passed }: { status: Status; passed: boolean }) { const copy = OUTCOME_COPY[status]; return <div className={`rounded-2xl border px-4 py-3 ${copy.tone}`}><p className="text-sm font-bold">{passed ? "Victory replay ready" : copy.title}</p></div>; }
/** Replay controls. ← / → step and Space plays or pauses while the replay has focus (see ReplayView). */
export function PlaybackControls(props: { cursor: number; total: number; playing: boolean; speed: number; speeds: number[]; onBack: () => void; onStep: () => void; onSkipStart: () => void; onSkipEnd: () => void; onToggle: () => void; onSpeedSet: (speed: number) => void }) {
  return (
    <div className="mq-playback" data-testid="playback">
      <button type="button" className="mq-playback__btn" onClick={props.onSkipStart}>⏮ Restart</button>
      <button type="button" className="mq-playback__btn" onClick={props.onBack} aria-keyshortcuts="ArrowLeft">◀ Back</button>
      <button type="button" className="mq-playback__btn mq-playback__btn--main" onClick={props.onToggle} aria-keyshortcuts="Space">{props.playing ? "⏸ Pause" : "▶ Play"}</button>
      <button type="button" className="mq-playback__btn" onClick={props.onStep} aria-keyshortcuts="ArrowRight">Step ▶</button>
      <button type="button" className="mq-playback__btn" onClick={props.onSkipEnd}>⏭ End</button>
      <span className="mq-playback__speeds" role="group" aria-label="Replay speed">
        {props.speeds.map((value) => <button key={value} type="button" className="mq-playback__btn mq-playback__speed" aria-pressed={props.speed === value} onClick={() => props.onSpeedSet(value)}>{value}×</button>)}
      </span>
      <span className="mq-playback__count">{props.total ? props.cursor + 1 : 0}/{props.total}</span>
    </div>
  );
}
export function SceneRenderer(props: { replay: ReplayCase | null; activeReadIndex?: number; vars: Record<string, unknown>; mode: string; stairs?: boolean; vault?: boolean; thorns?: boolean; events?: TimelineEvent[]; cursor?: number; frames?: StairsFrame[]; frameIndex?: number; source?: string }) {
  // Forest · Mallow (LC 746): the thorn steps with the chalk marks the player's code actually wrote.
  const thorns = props.thorns && props.replay ? thornStateAt(props.replay, props.events ?? props.replay.events, props.cursor ?? 0) : null;
  if (thorns) return <ThornSteps state={thorns} />;
  if (props.vault && props.replay && props.replay.input.structure === "array" && props.replay.input.values.length > 0) {
    const values = props.replay.input.values;
    const state = vaultStateAt(props.events ?? props.replay.events, props.cursor ?? 0, values.length, props.replay.actual);
    return <VaultRow values={values} target={props.replay.input.target} state={state} limit={props.replay.budget?.unit === "array_open" ? props.replay.budget.limit : undefined} />;
  }
  if (props.stairs && props.replay && props.replay.input.values.length === 0) return <StairsScene replay={props.replay} events={props.events ?? props.replay.events} cursor={props.cursor ?? 0} frames={props.frames} frameIndex={props.frameIndex} source={props.source} />;
  if (props.replay?.input.structure === "linked_list") return <LinkedListScene replay={props.replay} vars={props.vars} />;
  if (props.replay && props.replay.input.values.length === 0) return <CallScene replay={props.replay} />;
  return <ArrayScene {...props} />;
}
/** Replay header for challenges whose inputs are plain values rather than a list to draw. */
export function CallScene({ replay }: { replay: ReplayCase }) {
  return <div className="rounded-3xl border border-gold-300/20 bg-gradient-to-b from-stone-900 to-stone-950 p-4">
    <h2 className="text-xl font-bold">Replayed call</h2>
    <p className="mt-2 font-mono text-sm text-gold-100">{formatCaseArguments(replay)}</p>
    <p className="mt-2 text-sm text-stone-300">expected <span className="font-mono text-emerald-200">{formatValue(replay.expected)}</span> · returned <span className={`font-mono ${replay.passed ? "text-emerald-200" : "text-ruby-200"}`}>{formatValue(replay.actual)}</span></p>
    <p className="mt-2 text-xs text-stone-400">Step through to follow this call line by line.</p>
  </div>;
}
export function LinkedListScene({ replay, vars }: { replay: ReplayCase | null; vars: Record<string, unknown> }) { const values = replay?.input.values ?? []; return <div className="rounded-3xl border border-amethyst-300/20 bg-gradient-to-b from-stone-900 to-stone-950 p-4"><div className="mb-3 flex items-center justify-between"><h2 className="text-xl font-bold">Linked-list pointer scene</h2><p className="text-sm text-stone-400">pointer movement / relinking visible</p></div><div className="flex flex-wrap items-center gap-3">{values.map((value, index) => <div key={`${index}-${value}`} className="flex items-center gap-3"><div className="relative rounded-full border border-amethyst-200/50 bg-amethyst-300/15 px-4 py-3 text-center shadow-lg shadow-amethyst-950/40"><span className="block text-[0.65rem] text-amethyst-200">node {index}</span><b>{value}</b>{Object.values(trackedOnly(vars)).includes(index) ? <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded bg-brass-300 px-1 text-[0.6rem] font-bold text-stone-950">ptr</span> : null}</div>{index < values.length - 1 ? <span className="text-amethyst-200">⟶ portal</span> : null}</div>)}</div><p className="mt-3 text-xs text-stone-400">Replay reads `.val` and `.next` through ListNode proxies so portal checks are counted and shown in the event stream.</p></div>; }
export function ArrayScene({ replay, activeReadIndex, vars, mode }: { replay: ReplayCase | null; activeReadIndex?: number; vars: Record<string, unknown>; mode: string }) { const values = replay?.input.values ?? []; const target = replay?.input.target; const expected = replay?.input.expectedIndex; const large = mode === "skyline"; const shown = large ? values.slice(0, 80) : values; const pointers = Object.values(trackedOnly(vars)); return <div className="rounded-3xl border border-gold-300/20 bg-gradient-to-b from-stone-900 to-stone-950 p-4"><div className="mb-3 flex items-center justify-between"><h2 className="text-xl font-bold">Array scene: {large ? "skyline" : "doors"}</h2><p className="text-sm text-stone-400">target relic: <span className="text-gold-200">{String(target ?? "?")}</span></p></div><div className={`grid gap-2 ${large ? "grid-cols-[repeat(40,minmax(0,1fr))]" : "grid-cols-7"}`}>{shown.map((value, index) => { const isRead = index === activeReadIndex; const isExpected = index === expected; const hasPointer = pointers.includes(index); return <div key={`${index}-${value}`} className={`relative flex items-end justify-center rounded-xl border text-xs transition-all ${large ? "h-28" : "h-20"} ${isRead ? "border-gold-200 bg-gold-300/30 shadow-lg shadow-gold-300/30" : "border-white/10 bg-white/5"} ${isExpected ? "ring-2 ring-emerald-300" : ""}`}>{large ? <div className="w-full rounded-t-lg bg-gold-400/50" style={{ height: `${Math.max(8, (Number(value) / Math.max(1, values.length)) * 100)}%` }} /> : <><span className="absolute top-2 text-[0.65rem] text-stone-500">#{index}</span><span className="pb-4 font-bold">{value}</span></>}{hasPointer ? <span className="absolute -top-3 rounded bg-brass-300 px-1 text-[0.6rem] font-bold text-stone-950">var</span> : null}</div>; })}</div>{large && values.length > shown.length ? <p className="mt-2 text-xs text-stone-500">Showing first {shown.length} of {values.length} skyline bars to keep 3,000-step replays responsive.</p> : null}</div>; }
export function CodeTrace({ code, activeLine }: { code: string; activeLine?: number }) { return <div className="rounded-2xl border border-white/10 bg-black/30 p-3"><h3 className="mb-2 font-bold">Line movement</h3><pre className="max-h-80 overflow-auto font-mono text-xs leading-6">{code.split("\n").map((line, index) => <div key={index} className={activeLine === index + 1 ? "rounded bg-gold-300/20 text-gold-100" : "text-stone-400"}><span className="mr-3 inline-block w-6 text-right text-stone-600">{index + 1}</span>{line || " "}</div>)}</pre></div>; }
export function VarsPanel({ vars, event }: { vars: Record<string, unknown>; event?: TimelineEvent }) { return <div className="rounded-2xl border border-white/10 bg-black/30 p-3"><h3 className="font-bold">Variables + event</h3><pre className="mt-2 overflow-auto text-xs text-stone-300">{JSON.stringify({ vars, event }, null, 2)}</pre></div>; }
