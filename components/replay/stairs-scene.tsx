"use client";

import type { ReplayCase, TimelineEvent } from "../../lib/game-types";
import { buildStairs, formatCount, ways, type StairsModel } from "../../lib/stairs-replay";
import { PixelSprite } from "../medieval/sprites";

/**
 * Castle staircase for the Climbing Stairs quests. The knight climbs as the code computes each step;
 * when a step is computed, two ghost knights show the 1-hop and the 2-jump whose counts add up to it.
 * Recursive code shows every open call as its own knight. The pouch holds the two-slot variables.
 */
export function StairsScene({ replay, events, cursor }: { replay: ReplayCase; events: TimelineEvent[]; cursor: number }) {
  const model = buildStairs(replay, events, cursor);
  const call = Object.entries(replay.arguments ?? {}).map(([name, value]) => `${name}=${formatCount(typeof value === "number" ? value : null) || JSON.stringify(value)}`).join(", ");
  return (
    <div className="mq-stairs" data-testid="stairs-scene" data-mode={model.mode} data-view={model.view}>
      <div className="mq-stairs__head">
        <h2 className="m-0 text-lg font-bold">Castle stairs</h2>
        <span className="mq-stairs__call">{call ? `climb(${call})` : "climb"}</span>
        {model.mode === "recursion" && model.calls > 0 ? <span className="mq-stairs__calls" data-testid="stairs-calls">{model.calls} {model.calls === 1 ? "call" : "calls"}</span> : null}
      </div>
      {model.view === "stairs" ? <Staircase model={model} cursor={cursor} /> : <RouteScroll model={model} />}
      {model.pouch ? <Pouch model={model} cursor={cursor} /> : null}
      <p className="mq-stairs__caption" data-testid="stairs-caption">{model.caption}</p>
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
const formatAny = (value: unknown) => (typeof value === "number" ? formatCount(value) : JSON.stringify(value));
