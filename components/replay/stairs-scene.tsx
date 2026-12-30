"use client";

import { useEffect, useRef } from "react";
import type { ReplayCase, TimelineEvent } from "../../lib/game-types";
import { BEATS, BEAT_LABEL, buildCallTree, splitPairAssignment, type Beat, type CallNode, type CallTree, type StairsFrame } from "../../lib/stairs-beats";
import { buildStairs, formatCount, ways, type StairsModel } from "../../lib/stairs-replay";
import { pythonText } from "../../lib/python-value";
import { PixelSprite } from "../medieval/sprites";

/**
 * Castle staircase for the Climbing Stairs quests. The knight climbs as the code computes each step;
 * when a step is computed, two ghost knights show the 1-hop and the 2-jump whose counts add up to it.
 * Recursive code shows every open call as its own knight. The pouch holds the two-slot variables.
 */
export function StairsScene({ replay, events, cursor, frames, frameIndex, source }: {
  replay: ReplayCase;
  events: TimelineEvent[];
  /** Timeline event shown. */
  cursor: number;
  /** Beat plan (lib/stairs-beats) and the frame being shown; absent = one frame per event. */
  frames?: StairsFrame[];
  frameIndex?: number;
  /** The code that ran, so the assignment line can be shown with the acting part lit up. */
  source?: string;
}) {
  const model = buildStairs(replay, events, cursor);
  const frame = frames && frameIndex !== undefined ? frames[Math.min(frameIndex, frames.length - 1)] : undefined;
  const crumbling = model.mode === "loop" && model.view === "stairs";
  const beat = crumbling && model.jump ? frame?.beat ?? null : null;
  const tree = model.mode === "recursion" ? buildCallTree(events, cursor) : null;
  const call = Object.entries(replay.arguments ?? {}).map(([name, value]) => `${name}=${formatCount(typeof value === "number" ? value : null) || pythonText(value)}`).join(", ");
  const caption = beat ? beatCaption(model, beat) : tree?.caption ?? model.caption;
  return (
    <div className="mq-stairs" data-testid="stairs-scene" data-mode={model.mode} data-view={model.view} data-beat={beat ?? undefined}>
      <div className="mq-stairs__head">
        <h2 className="m-0 text-lg font-bold">Castle stairs</h2>
        <span className="mq-stairs__call">{call ? `climb(${call})` : "climb"}</span>
        {model.mode === "recursion" && model.calls > 0 ? <span className="mq-stairs__calls" data-testid="stairs-calls">{model.calls} {model.calls === 1 ? "call" : "calls"}</span> : null}
      </div>
      {crumbling && frames && frameIndex !== undefined ? <BeatTrack frames={frames} frameIndex={frameIndex} /> : null}
      {crumbling ? <CrumblingStairs model={model} beat={beat} cursor={cursor} /> : model.view === "stairs" ? <Staircase model={model} cursor={cursor} /> : <RouteScroll model={model} />}
      {crumbling && beat && frame?.line && source ? <BeatCode line={source.split("\n")[frame.line - 1] ?? ""} beat={beat} /> : null}
      {crumbling && model.pouch ? <BeatPouch model={model} beat={beat} /> : model.pouch ? <Pouch model={model} cursor={cursor} /> : null}
      {crumbling ? <BeatChips model={model} beat={beat} /> : null}
      {tree ? <CallTreeView tree={tree} /> : null}
      {model.note ? <p className="mq-stairs__caption" data-testid="stairs-note">{model.note}</p> : null}
      <p className="mq-stairs__caption" data-testid="stairs-caption">{caption}</p>
    </div>
  );
}

// ---------------------------------------------------------------- crumbling staircase (loop solutions)

type StepState = "held" | "future" | "building" | "crack" | "falling" | "gone" | "wrong";

function heldSteps(model: StairsModel, beat: Beat | null): number[] {
  const to = model.jump?.to;
  const held = beat && to !== undefined
    ? beat === "add" || beat === "slide" ? [to - 2, to - 1] : beat === "forget" ? [to - 1] : [to - 1, to]
    : [model.knight - 1, model.knight];
  return held.filter((k) => k >= 0);
}

function stepState(k: number, model: StairsModel, beat: Beat | null, held: number[], knight: number): StepState {
  const to = model.jump?.to;
  const value = model.steps[k];
  const midBeat = beat !== null && beat !== "store" && k === to;
  if (k === model.firstWrong && value !== null && !midBeat) return "wrong";
  // The step about to be forgotten cracks while its count is still in the pouch, then falls.
  if (beat && to !== undefined && k === to - 2 && beat === "slide") return "crack";
  if (beat && to !== undefined && k === to - 2 && beat === "forget") return "falling";
  if (held.includes(k)) return "held";
  if (beat && to !== undefined && k === to) return beat === "forget" ? "building" : "future";
  if (value === null || k > knight) return "future";
  return "gone";
}

function CrumblingStairs({ model, beat, cursor }: { model: StairsModel; beat: Beat | null; cursor: number }) {
  const count = model.top + 1;
  const held = heldSteps(model, beat);
  const knight = beat && beat !== "store" && model.jump ? model.jump.to - 1 : model.knight;
  const jump = model.jump;
  return (
    <div className="mq-stairs__stage mq-crumble" style={{ ["--steps" as string]: count }}>
      {model.steps.slice(0, count).map((value, k) => {
        const state = stepState(k, model, beat, held, knight);
        const shown = state === "held" || state === "wrong" || state === "crack" || state === "falling" ? value : state === "building" ? jump?.sum ?? null : null;
        return (
          <div key={k} className="mq-step" data-testid={`stair-${k}`} data-state={state} data-value={value ?? ""} data-wrong={state === "wrong" || undefined} style={{ ["--k" as string]: k }} title={`Step ${k}: ${STATE_WORDS[state]}`}>
            <div className="mq-step__slot">
              {knight === k ? <span className="mq-step__knight" data-testid="stairs-knight" key={`knight-${cursor}-${beat}`}><PixelSprite name="knight" scale={2} /></span> : null}
              {k === model.top ? <span className="mq-step__flag"><PixelSprite name="banner" scale={2} /></span> : null}
              {model.failedStep === k ? <span className="mq-step__thorns" aria-hidden="true">✖</span> : null}
            </div>
            <div className="mq-step__block" key={state === "falling" ? `fall-${cursor}` : state}>
              {state === "gone" ? null : <span className="mq-step__value">{formatCount(shown)}</span>}
              {state === "wrong" ? <span className="mq-step__should">should be {formatCount(ways(k))}</span> : null}
              {state === "gone" ? null : <span className="mq-step__number">{k}</span>}
              {state === "falling" ? <span className="mq-step__dust" aria-hidden="true" /> : null}
            </div>
          </div>
        );
      })}
      {beat === "add" && jump ? (
        <p className="mq-stairs__merge" data-testid="stairs-merge" key={`merge-${cursor}`}>
          {formatCount(jump.twoValue)} + {formatCount(jump.oneValue)} = <b>{formatCount(jump.sum)}</b>
        </p>
      ) : null}
      {beat ? null : <Summit model={model} />}
    </div>
  );
}

const STATE_WORDS: Record<StepState, string> = {
  held: "in the pouch", future: "not built yet", building: "being built", crack: "cracking", falling: "crumbling", gone: "crumbled (forgotten)", wrong: "wrong count"
};

function beatCaption(model: StairsModel, beat: Beat): string {
  const jump = model.jump!;
  const [x, y] = model.pouch?.names ?? ["a", "b"];
  const newA = model.pouch?.a ?? jump.oneValue;
  const number = `Beat ${BEATS.indexOf(beat) + 1} · `;
  if (beat === "add") {
    const off = jump.twoValue + jump.oneValue !== jump.sum ? ` (${formatCount(jump.twoValue)} + ${formatCount(jump.oneValue)} is really ${formatCount(jump.twoValue + jump.oneValue)})` : "";
    return `${number}Add: Python works out the right side first. ${x} + ${y} = ${formatCount(jump.twoValue)} + ${formatCount(jump.oneValue)} → ${formatCount(jump.sum)}${off}, the routes to step ${jump.to}.`;
  }
  if (beat === "slide") return newA === jump.oneValue ? `${number}Slide: ${y}'s ${formatCount(jump.oneValue)} moves into ${x}.` : `${number}Slide: ${x} gets ${formatCount(newA)}.`;
  if (beat === "forget") return `${number}Forget: the old ${x} (${formatCount(jump.twoValue)}) has nowhere to go and falls out; step ${jump.twoFrom} crumbles.`;
  const wrong = model.firstWrong === jump.to ? ` ✖ Step ${jump.to} should be ${formatCount(ways(jump.to))}.` : "";
  return `${number}Store: ${formatCount(jump.sum)} goes into ${y}, step ${jump.to} is built, and the knight climbs onto it.${wrong}`;
}

function BeatTrack({ frames, frameIndex }: { frames: StairsFrame[]; frameIndex: number }) {
  const total = frames.reduce((max, frame) => Math.max(max, (frame.jumpIndex ?? -1) + 1), 0);
  if (!total) return null;
  const at = Math.min(frameIndex, frames.length - 1);
  const frame = frames[at];
  const finished = frames.slice(0, at + 1).filter((item) => item.beat === "store").length;
  const current = frame.jumpIndex ?? (finished > 0 ? finished - 1 : -1);
  const beatIndex = frame.beat ? BEATS.indexOf(frame.beat) : 3;
  const label = frame.beat
    ? `Loop step ${current + 1} of ${total} · beat ${beatIndex + 1} of 4 (${BEAT_LABEL[frame.beat]})`
    : finished ? `Loop step ${finished} of ${total} done` : `Before the loop · ${total} loop steps`;
  return (
    <div className="mq-beats" data-testid="beat-track">
      <div className="mq-beats__ticks" aria-hidden="true">
        {Array.from({ length: total }, (_, step) => (
          <span key={step} className="mq-beats__tick" data-now={step === current && frame.beat ? true : undefined}>
            {BEATS.map((name, index) => <i key={name} data-on={step < current || (step === current && (frame.beat ? index <= beatIndex : step < finished)) || undefined} />)}
          </span>
        ))}
      </div>
      <p className="mq-beats__label" data-testid="beat-label">{label}</p>
    </div>
  );
}

function BeatCode({ line, beat }: { line: string; beat: Beat }) {
  const parts = splitPairAssignment(line);
  if (!parts) return <pre className="mq-beatcode" data-testid="beat-code"><mark>{line.trim()}</mark></pre>;
  const lit = {
    add: [false, false, false, true], slide: [true, false, true, false], forget: [true, false, false, false], store: [false, true, false, true]
  }[beat];
  const [x, y] = parts.left;
  const [p, q] = parts.right;
  const part = (text: string, on: boolean) => (on ? <mark>{text}</mark> : <span className="mq-beatcode__dim">{text}</span>);
  return (
    <pre className="mq-beatcode" data-testid="beat-code" aria-label={`Line being acted out: ${line.trim()}`}>
      {part(x, lit[0])}<span className="mq-beatcode__dim">, </span>{part(y, lit[1])}<span className="mq-beatcode__dim"> = </span>{part(p, lit[2])}<span className="mq-beatcode__dim">, </span>{part(q, lit[3])}
      {beat === "forget" ? <span className="mq-beatcode__note">  # old {x} is overwritten</span> : null}
    </pre>
  );
}

function Coin({ value, kind = "", testId }: { value: number | null | undefined; kind?: string; testId?: string }) {
  return <span className={`mq-coin ${kind}`} data-testid={testId}>{formatCount(value)}</span>;
}

function BeatPouch({ model, beat }: { model: StairsModel; beat: Beat | null }) {
  const pouch = model.pouch!;
  const [x, y] = pouch.names;
  const jump = model.jump;
  const means = (k: number) => (k >= 0 ? `routes to step ${k}` : "");
  let air: React.ReactNode = null;
  let slotA: React.ReactNode = <Coin value={pouch.a} />;
  let slotB: React.ReactNode = <Coin value={pouch.b} />;
  let meansA = means(model.knight - 1);
  let meansB = means(model.knight);
  let fall: React.ReactNode = null;
  if (beat && jump) {
    const oldA = jump.twoValue, oldB = jump.oneValue, sum = jump.sum;
    meansA = means(jump.to - 2);
    meansB = means(jump.to - 1);
    if (beat === "add") {
      air = <><Coin value={oldA} kind="mq-coin--lift" /><b>+</b><Coin value={oldB} kind="mq-coin--lift" /><b>=</b><Coin value={sum} kind="mq-coin--new" testId="pouch-new" /></>;
      slotA = <Coin value={oldA} kind="mq-coin--ghost" />;
      slotB = <Coin value={oldB} kind="mq-coin--ghost" />;
    } else if (beat === "slide") {
      air = <Coin value={sum} kind="mq-coin--new" />;
      slotA = <><Coin value={oldA} /><Coin value={pouch.a} kind="mq-coin--slide" /></>;
      slotB = <span className="mq-bpouch__empty">empty for a moment</span>;
      meansB = "";
    } else if (beat === "forget") {
      air = <Coin value={sum} kind="mq-coin--new" />;
      slotA = <Coin value={pouch.a} />;
      fall = <span className="mq-bpouch__fall" data-testid="pouch-forgotten"><Coin value={oldA} kind="mq-coin--drop" /><span className="mq-bpouch__tag">forgotten</span></span>;
      slotB = <span className="mq-bpouch__empty">empty for a moment</span>;
      meansA = means(jump.to - 1);
      meansB = "";
    } else {
      air = <span className="mq-bpouch__arrow" aria-hidden="true">↓</span>;
      slotA = <Coin value={pouch.a} />;
      slotB = <Coin value={sum} kind="mq-coin--new mq-coin--store" />;
      meansA = means(jump.to - 1);
      meansB = means(jump.to);
    }
  }
  return (
    <div className="mq-bpouch" data-testid="stairs-pouch" data-beat={beat ?? undefined}>
      <div className="mq-bpouch__air">{air}</div>
      <div className="mq-bpouch__bag">
        <span className="mq-bpouch__label">Pouch</span>
        <div className="mq-bpouch__slot" data-testid="pouch-slot-a"><b>{x}</b><span className="mq-bpouch__coins">{slotA}</span><small>{meansA}</small>{fall}</div>
        <div className="mq-bpouch__slot" data-testid="pouch-slot-b"><b>{y}</b><span className="mq-bpouch__coins">{slotB}</span><small>{meansB}</small></div>
      </div>
    </div>
  );
}

function BeatChips({ model, beat }: { model: StairsModel; beat: Beat | null }) {
  const jump = model.jump;
  let chips: React.ReactNode = null;
  if (beat && jump) {
    const [x] = model.pouch?.names ?? ["a"];
    if (beat === "add") chips = <span className="mq-chip">new value <em>{formatCount(jump.sum)}</em> = routes to step {jump.to}</span>;
    else if (beat === "slide") chips = <Change name={x} from={jump.twoValue} to={model.pouch?.a} />;
    else if (beat === "forget") chips = <span className="mq-chip">step {jump.twoFrom} crumbles: no longer stored</span>;
    else chips = (model.changes ?? []).map((row) => (row.same ? <span key={row.name} className="mq-chip mq-chip--same">{row.name} {show(row.to)} (same)</span> : <Change key={row.name} name={row.name} from={row.from} to={row.to} />));
  }
  return <div className="mq-chips" data-testid="beat-chips">{chips}</div>;
}

function Change({ name, from, to }: { name: string; from: unknown; to: unknown }) {
  return <span className="mq-chip" data-testid={`change-${name}`}>{name} <s>{show(from)}</s> <span aria-label="becomes">→</span> <em>{show(to)}</em></span>;
}

const show = (value: unknown) => (value === undefined ? "—" : typeof value === "number" ? formatCount(value) : pythonText(value));

// ---------------------------------------------------------------- recursion call tree

const ROW = 46;
const INDENT = 30;

/**
 * Sideways call tree: calls are listed top to bottom in the order they happen, indented by depth, and a
 * rope runs from each caller down to its calls (sapphire = first call, amethyst = second). It fits the
 * narrow combat log, unlike a top-down tree that grows wider with every leaf.
 */
function CallTreeView({ tree }: { tree: CallTree }) {
  const box = useRef<HTMLDivElement | null>(null);
  const order = new Map(tree.nodes.map((node, index) => [node.id, index]));
  const byId = new Map(tree.nodes.map((node) => [node.id, node]));
  const pos = (node: CallNode) => ({ x: node.depth * INDENT, y: (order.get(node.id) ?? 0) * ROW });
  const height = Math.max(tree.nodes.length, 1) * ROW;
  const width = (Math.max(...tree.nodes.map((node) => node.depth), 0) + 1) * INDENT + 470;
  const focus = tree.nodes.find((node) => node.id === tree.returning?.to) ?? tree.nodes.find((node) => node.status === "running");
  const focusY = focus ? pos(focus).y : 0;
  useEffect(() => {
    const element = box.current;
    if (element && focus) element.scrollTop = Math.max(0, focusY - element.clientHeight / 2 + ROW);
  }, [focus, focusY]);
  const from = tree.returning ? byId.get(tree.returning.from) : undefined;
  const to = tree.returning ? byId.get(tree.returning.to) : undefined;
  return (
    <div className="mq-calltree" data-testid="call-tree">
      <div className="mq-calltree__legend">
        <span><i className="mq-calltree__key" data-side="0" /> first call (n-1)</span>
        <span><i className="mq-calltree__key" data-side="1" /> second call (n-2)</span>
        <span>⏳ waiting for its calls</span>
        <span className="mq-calltree__seenkey">seen before = repeated work</span>
      </div>
      <div ref={box} className="mq-calltree__scroll" tabIndex={0} role="group" aria-label={`Call tree: ${tree.nodes.length} of ${tree.total} calls so far`}>
        <div className="mq-calltree__stage" style={{ width, height }}>
          <svg className="mq-calltree__ropes" width={width} height={height} aria-hidden="true">
            {tree.nodes.filter((node) => node.parent !== null && byId.has(node.parent)).map((node) => {
              const parent = pos(byId.get(node.parent!)!);
              const child = pos(node);
              const x = parent.x + 14, y1 = parent.y + ROW - 8, y2 = child.y + ROW / 2;
              return <path key={node.id} data-side={node.side ?? undefined} d={`M${x} ${y1} V ${y2 - 6} Q ${x} ${y2}, ${x + 6} ${y2} H ${child.x + 4}`} />;
            })}
          </svg>
          {tree.nodes.map((node) => {
            const { x, y } = pos(node);
            const sub = node.status === "waiting" ? "⏳ waiting" : node.status === "running" ? "▶ running" : node.status === "crashed" ? "✖ crashed"
              : node.childValues.length > 1 ? `${node.childValues.map(formatCount).join(" + ")} = ${formatCount(node.value)}` : `returns ${formatCount(node.value)}`;
            return (
              <div key={node.id} className="mq-callnode" data-testid="call-node" data-status={node.status} data-side={node.side ?? "root"} style={{ left: x, top: y, height: ROW }}>
                <span className="mq-callnode__knight" aria-hidden="true"><PixelSprite name="knight" scale={2} /></span>
                <span className="mq-callnode__name">{node.label}{node.status === "done" ? " ✓" : ""}</span>
                <span className="mq-callnode__sub">{sub}</span>
                {node.seenBefore ? <span className="mq-callnode__seen" data-testid="call-seen">seen before ×{node.seenBefore + 1}</span> : null}
              </div>
            );
          })}
          {from && to && tree.returning ? (
            <span className="mq-coin mq-coin--new mq-calltree__coin" key={`coin-${from.id}`} data-testid="call-coin"
              // Climbs the caller's rope and stops just under the caller.
              style={{ left: pos(to).x + 14, top: pos(from).y + 7, ["--dx" as string]: "0px", ["--dy" as string]: `${pos(to).y + ROW - 6 - (pos(from).y + 7)}px` }}>
              {formatCount(tree.returning.value)}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Staircase({ model, cursor }: { model: StairsModel; cursor: number }) {
  const count = model.top + 1;
  const crashStep = model.failedStep;
  return (
    <div className="mq-stairs__stage" style={{ ["--steps" as string]: count }}>
      {model.steps.slice(0, count).map((value, k) => {
        const wrong = model.firstWrong !== null && k >= model.firstWrong && value !== null && k === model.firstWrong;
        const isJumpTarget = model.jump?.to === k;
        return (
          <div key={k} className="mq-step" data-testid={`stair-${k}`} data-value={value ?? ""} data-wrong={wrong || undefined} data-new={isJumpTarget || undefined} style={{ ["--k" as string]: k }}>
            <div className="mq-step__slot">
              {model.knight === k ? <span className="mq-step__knight" data-testid="stairs-knight" key={`knight-${cursor}`}><PixelSprite name="knight" scale={2} /></span> : null}
              {model.ghosts.includes(k) && model.knight !== k ? <span className="mq-step__ghost" title="Waiting call"><PixelSprite name="knight" scale={2} /></span> : null}
              {model.jump?.oneFrom === k ? <span className="mq-step__ghost mq-step__ghost--hop" key={`hop-${cursor}`}>+1</span> : null}
              {model.jump?.twoFrom === k ? <span className="mq-step__ghost mq-step__ghost--jump" key={`jump-${cursor}`}>+2</span> : null}
              {k === model.top ? <span className="mq-step__flag"><PixelSprite name="banner" scale={2} /></span> : null}
              {crashStep === k ? <span className="mq-step__thorns" aria-hidden="true">✖</span> : null}
            </div>
            <div className="mq-step__block">
              <span className="mq-step__value">{formatCount(value)}</span>
              {wrong ? <span className="mq-step__should">should be {formatCount(ways(k))}</span> : null}
              <span className="mq-step__number">{k}</span>
            </div>
          </div>
        );
      })}
      {model.jump ? (
        <p className="mq-stairs__merge" data-testid="stairs-merge" key={`merge-${cursor}`}>
          {formatCount(model.jump.oneValue)} + {formatCount(model.jump.twoValue)} = <b>{formatCount(model.jump.sum)}</b>
        </p>
      ) : null}
      <Summit model={model} />
    </div>
  );
}

function Summit({ model }: { model: StairsModel }) {
  const outcome = model.outcome;
  if (!outcome) return null;
  if (outcome.kind === "passed") return <p className="mq-stairs__summit mq-stairs__summit--ok" data-testid="stairs-outcome"><PixelSprite name="check" scale={2} />Summit reached: {formatCount(numberOr(outcome.actual))} routes</p>;
  if (outcome.kind === "wrong") return <p className="mq-stairs__summit mq-stairs__summit--bad" data-testid="stairs-outcome"><PixelSprite name="cross" scale={2} />Returned {formatAny(outcome.actual)}, expected {formatAny(outcome.expected)}</p>;
  if (outcome.kind === "stuck") return <p className="mq-stairs__summit mq-stairs__summit--bad" data-testid="stairs-outcome"><PixelSprite name="cross" scale={2} />Stuck on step {model.failedStep}: the loop never finished</p>;
  if (outcome.kind === "repeated") return <p className="mq-stairs__summit mq-stairs__summit--bad" data-testid="stairs-outcome"><PixelSprite name="cross" scale={2} />Too much repeated work</p>;
  return <p className="mq-stairs__summit mq-stairs__summit--bad" data-testid="stairs-outcome"><PixelSprite name="cross" scale={2} />{outcome.message}{outcome.line ? ` (line ${outcome.line})` : ""}</p>;
}

/** Big inputs: a written list instead of a staircase that would be too small to read. */
function RouteScroll({ model }: { model: StairsModel }) {
  const written = model.steps.map((value, k) => ({ value, k })).filter((row) => row.value !== null);
  return (
    <div className="mq-scroll mq-stairs__routes">
      <span className="mq-scroll__rod" aria-hidden="true" />
      <div className="mq-ledger">
        <p className="mq-ledger__head">Route scroll · {model.top} steps</p>
        <ul className="mq-ledger__list" aria-label="Routes per step">
          {written.slice(-8).map(({ value, k }) => (
            <li key={k} className="mq-ledger__row" data-wrong={model.firstWrong === k || undefined}>
              <span className="mq-ledger__icon">{model.knight === k ? <PixelSprite name="knight" scale={2} /> : null}</span>
              <span className="mq-ledger__item">Step {k}</span>
              <span className="mq-ledger__amount">{formatCount(value)}</span>
            </li>
          ))}
        </ul>
        <Summit model={model} />
      </div>
      <span className="mq-scroll__rod" aria-hidden="true" />
    </div>
  );
}

function Pouch({ model, cursor }: { model: StairsModel; cursor: number }) {
  const pouch = model.pouch!;
  const shifted = Boolean(model.jump);
  return (
    <div className="mq-pouch" data-testid="stairs-pouch" data-shift={shifted || undefined} key={shifted ? `shift-${cursor}` : "pouch"}>
      <span className="mq-pouch__bag" aria-hidden="true"><PixelSprite name="coin" scale={2} /></span>
      <span className="mq-pouch__label">Pouch</span>
      <span className="mq-pouch__slot mq-pouch__slot--a"><b>{pouch.names[0]}</b> {formatCount(pouch.a)}</span>
      <span className="mq-pouch__slot mq-pouch__slot--b"><b>{pouch.names[1]}</b> {formatCount(pouch.b)}</span>
    </div>
  );
}

const numberOr = (value: unknown) => (typeof value === "number" ? value : null);
const formatAny = (value: unknown) => (typeof value === "number" ? formatCount(value) : pythonText(value));
